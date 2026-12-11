from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import secrets
from threading import Barrier, Event
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
import psycopg

from app.auth import token_digest
from app.database import connect
from app.main import app
from app import results
from app.tournament_models import ResultResponse
import test_tournaments as fixtures


class ResultTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.TournamentTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.client = self.fixture.client
        self.headers = self.fixture.headers
        self.path = (f"/api/v1/torneos/{self.fixture.tournament}"
                     f"/partidos/{self.fixture.scheduled_match}/resultado")
        self.participant = uuid4()
        token = secrets.token_urlsafe(32)
        self.reader_headers = {"Authorization": f"Bearer {token}"}
        self.addCleanup(self.cleanup_participant)
        with connect() as db:
            db.execute("UPDATE usuarios SET rol = 'organizador' WHERE id = %s", (self.fixture.user,))
            db.execute(
                """INSERT INTO usuarios (id, correo, nombre, contrasena_hash, rol)
                   VALUES (%s, %s, 'Participante', 'fixture-no-login', 'participante')""",
                (self.participant, f"{self.participant}@example.com"),
            )
            db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)",
                       (self.fixture.tournament, self.participant))
            db.execute(
                "INSERT INTO sesiones (usuario_id, token_hash, expira_en) VALUES (%s, %s, %s)",
                (self.participant, token_digest(token), datetime.now(timezone.utc) + timedelta(days=7)),
            )

    def cleanup_participant(self):
        with connect() as db:
            db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (self.participant,))
            db.execute("DELETE FROM usuarios WHERE id = %s", (self.participant,))

    def put(self, home=3, away=1, version=1):
        return self.client.put(self.path, headers=self.headers, json={
            "goles_local": home, "goles_visitante": away, "version_esperada": version,
        })

    def stored_state(self):
        with connect() as db:
            return db.execute(
                """SELECT p.estado, p.goles_local, p.goles_visitante, p.version,
                          p.actualizado_en, t.revision FROM partidos p
                   JOIN torneos t ON t.id = p.torneo_id WHERE p.id = %s""",
                (self.fixture.scheduled_match,),
            ).fetchone()

    def reader_snapshot(self):
        response = self.client.get(
            f"/api/v1/torneos/{self.fixture.tournament}/snapshot", headers=self.reader_headers,
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def assert_error(self, response, status, code):
        self.assertEqual(response.status_code, status, response.text)
        self.assertEqual(response.json()["error"]["codigo"], code)
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_confirmed_result_is_persisted_and_visible_from_another_session(self):
        before = self.stored_state()
        response = self.put()
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["revision_torneo"], 2)
        self.assertEqual(body["partido"]["estado"], "finalizado")
        self.assertEqual(body["partido"]["version"], 2)
        self.assertTrue(body["partido"]["actualizado_en"].endswith("Z"))
        stored = self.stored_state()
        self.assertEqual(stored[:4], ("finalizado", 3, 1, 2))
        self.assertGreater(stored[4], before[4])
        snapshot = self.reader_snapshot()
        self.assertEqual(snapshot["torneo"]["revision"], body["revision_torneo"])
        matches = [game for round_ in snapshot["jornadas"] for game in round_["partidos"]]
        self.assertIn(body["partido"], matches)
        winner = next(row for row in snapshot["tabla"] if row["equipo_id"] == str(self.fixture.teams[2]))
        self.assertEqual((winner["pj"], winner["pg"], winner["gf"], winner["puntos"]), (1, 1, 3, 3))

    def test_correction_replaces_result_without_counting_match_twice(self):
        self.assertEqual(self.put().status_code, 200)
        response = self.put(0, 0, version=2)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["revision_torneo"], 3)
        self.assertEqual(response.json()["partido"]["version"], 3)
        table = {row["equipo_id"]: row for row in self.reader_snapshot()["tabla"]}
        for team in self.fixture.teams[2:]:
            row = table[str(team)]
            self.assertEqual((row["pj"], row["pg"], row["pe"], row["gf"], row["gc"], row["puntos"]),
                             (1, 0, 1, 0, 0, 1))

    def test_retry_preserves_versions_and_timestamp_even_with_old_version(self):
        original = self.put().json()
        state = self.stored_state()
        for version in (1, 2):
            response = self.put(version=version)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), original)
            self.assertEqual(self.stored_state(), state)

    def test_stale_correction_returns_conflict_without_changes(self):
        self.assertEqual(self.put().status_code, 200)
        state = self.stored_state()
        self.assert_error(self.put(1, 5), 409, "CONFLICTO_VERSION")
        self.assertEqual(self.stored_state(), state)

    def test_authorization_and_resource_boundaries(self):
        body = {"goles_local": 3, "goles_visitante": 1, "version_esperada": 1}
        cases = [
            (self.path, {}, 401, "SESION_INVALIDA"),
            (self.path, {"Authorization": "Bearer no-valido"}, 401, "SESION_INVALIDA"),
            (self.path, self.reader_headers, 403, "PERMISO_DENEGADO"),
            (self.path.replace(str(self.fixture.tournament), str(self.fixture.other)),
             self.headers, 404, "TORNEO_NO_ENCONTRADO"),
            (self.path.replace(str(self.fixture.tournament), str(uuid4())),
             self.headers, 404, "TORNEO_NO_ENCONTRADO"),
            (self.path.replace(str(self.fixture.scheduled_match), str(uuid4())),
             self.headers, 404, "PARTIDO_NO_ENCONTRADO"),
        ]
        state = self.stored_state()
        for path, headers, status, code in cases:
            with self.subTest(status=status, code=code):
                self.assert_error(self.client.put(path, headers=headers, json=body), status, code)
        with connect() as db:
            db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)",
                       (self.fixture.other, self.fixture.user))
        wrong_tournament = self.path.replace(str(self.fixture.tournament), str(self.fixture.other))
        self.assert_error(self.client.put(wrong_tournament, headers=self.headers, json=body),
                          404, "PARTIDO_NO_ENCONTRADO")
        self.assertEqual(self.stored_state(), state)

    def test_rejects_invalid_scores_versions_and_identifiers(self):
        valid = {"goles_local": 3, "goles_visitante": 1, "version_esperada": 1}
        state = self.stored_state()
        for field in valid:
            invalid = (0, -1, 1.5, True, "1", None) if field == "version_esperada" else (
                -1, 100, 1.5, True, "1", None,
            )
            for value in invalid:
                with self.subTest(field=field, value=value):
                    self.assert_error(self.client.put(self.path, headers=self.headers,
                                                      json={**valid, field: value}), 422, "VALIDACION")
            self.assert_error(self.client.put(self.path, headers=self.headers,
                                              json={key: value for key, value in valid.items() if key != field}),
                              422, "VALIDACION")
        for identifier in (self.fixture.tournament, self.fixture.scheduled_match):
            self.assert_error(self.client.put(self.path.replace(str(identifier), "no-es-uuid"),
                                              headers=self.headers, json=valid), 422, "VALIDACION")
        self.assertEqual(self.stored_state(), state)
        self.assertEqual(self.put(0, 99).status_code, 200)

    def concurrent_puts(self, requests):
        barrier = Barrier(len(requests))

        def submit(request):
            path, home, away = request
            with TestClient(app, raise_server_exceptions=False) as client:
                barrier.wait(timeout=5)
                return client.put(path, headers=self.headers, json={
                    "goles_local": home, "goles_visitante": away, "version_esperada": 1,
                })

        with ThreadPoolExecutor(max_workers=len(requests)) as executor:
            return list(executor.map(submit, requests))

    def test_concurrent_different_scores_have_one_winner_and_one_conflict(self):
        responses = self.concurrent_puts([(self.path, 3, 1), (self.path, 2, 5)])
        self.assertEqual(sorted(response.status_code for response in responses), [200, 409])
        winner = next(response.json() for response in responses if response.status_code == 200)
        loser = next(response for response in responses if response.status_code == 409)
        self.assert_error(loser, 409, "CONFLICTO_VERSION")
        state = self.stored_state()
        self.assertEqual(state[1:4], (winner["partido"]["goles_local"], winner["partido"]["goles_visitante"], 2))
        self.assertEqual(state[-1], 2)

    def test_concurrent_identical_scores_only_increment_once(self):
        responses = self.concurrent_puts([(self.path, 3, 1), (self.path, 3, 1)])
        self.assertEqual([response.status_code for response in responses], [200, 200])
        self.assertEqual(responses[0].json(), responses[1].json())
        self.assertEqual(self.stored_state()[:4], ("finalizado", 3, 1, 2))
        self.assertEqual(self.stored_state()[-1], 2)
        winner = next(row for row in self.reader_snapshot()["tabla"]
                      if row["equipo_id"] == str(self.fixture.teams[2]))
        self.assertEqual((winner["pj"], winner["puntos"]), (1, 3))

    def test_concurrent_different_matches_preserve_tournament_revision(self):
        other_path = self.path.replace(str(self.fixture.scheduled_match), str(self.fixture.first_match))
        responses = self.concurrent_puts([(self.path, 3, 1), (other_path, 5, 0)])
        self.assertEqual([response.status_code for response in responses], [200, 200])
        self.assertEqual(sorted(response.json()["revision_torneo"] for response in responses), [2, 3])
        snapshot = self.reader_snapshot()
        self.assertEqual(snapshot["torneo"]["revision"], 3)
        self.assertEqual([game["version"] for round_ in snapshot["jornadas"]
                          for game in round_["partidos"]], [2, 2])

    def test_failed_transaction_rolls_back_match_and_tournament(self):
        state = self.stored_state()
        with self.assertLogs("app.errors", level="ERROR"):
            with patch("app.results.ResultResponse", side_effect=RuntimeError("detalle-interno")):
                response = self.put()
        self.assert_error(response, 500, "ERROR_INTERNO")
        self.assertNotIn("detalle-interno", response.text)
        self.assertEqual(self.stored_state(), state)
        self.assertEqual(self.put().status_code, 200)

    def test_failed_commit_never_returns_success(self):
        state = self.stored_state()
        db = connect()
        self.addCleanup(db.close)
        with self.assertLogs("app.errors", level="WARNING"):
            with patch.object(db, "commit", side_effect=psycopg.OperationalError("commit no confirmado")) as commit:
                with patch("app.results.connect", return_value=db):
                    response = self.put()
                commit.assert_called_once()
        self.assert_error(response, 503, "SERVICIO_NO_DISPONIBLE")
        self.assertTrue(db.closed)
        self.assertEqual(self.stored_state(), state)
        self.assertEqual(self.put().status_code, 200)

    def test_access_withdrawn_after_initial_authorization_blocks_write(self):
        changes = (
            ("UPDATE usuarios SET rol = 'participante' WHERE id = %s", 403, "PERMISO_DENEGADO"),
            ("DELETE FROM torneo_miembros WHERE usuario_id = %s", 404, "TORNEO_NO_ENCONTRADO"),
        )
        state = self.stored_state()
        for sql, status, code in changes:
            with self.subTest(code=code):
                with connect() as db:
                    db.execute("UPDATE usuarios SET rol = 'organizador' WHERE id = %s", (self.fixture.user,))

                def withdraw_before_write(*args):
                    with connect() as db:
                        db.execute(sql, (self.fixture.user,))
                    return results.save_result(*args)

                with patch("app.tournaments.save_result", side_effect=withdraw_before_write):
                    self.assert_error(self.put(), status, code)
                self.assertEqual(self.stored_state(), state)

    def test_uncommitted_result_is_hidden_and_permissions_are_locked_until_commit(self):
        prepared, release = Event(), Event()

        def wait_before_commit(**values):
            response = ResultResponse(**values)
            prepared.set()
            if not release.wait(timeout=5):
                raise TimeoutError("La prueba no liberó la transacción.")
            return response

        with ThreadPoolExecutor(max_workers=1) as executor:
            try:
                with patch("app.results.ResultResponse", side_effect=wait_before_commit):
                    future = executor.submit(self.put)
                    self.assertTrue(prepared.wait(timeout=5))
                    old = self.reader_snapshot()
                    self.assertEqual(old["torneo"]["revision"], 1)
                    games = [game for round_ in old["jornadas"] for game in round_["partidos"]]
                    pending = next(game for game in games if game["id"] == str(self.fixture.scheduled_match))
                    self.assertEqual(pending["estado"], "programado")
                    self.assertEqual(pending["version"], 1)
                    # Otra transacción no puede retirar el rol o la pertenencia
                    # entre su comprobación y la confirmación del marcador.
                    for sql in (
                        "UPDATE usuarios SET rol = 'participante' WHERE id = %s",
                        "DELETE FROM torneo_miembros WHERE usuario_id = %s",
                    ):
                        with self.assertRaises(psycopg.errors.LockNotAvailable):
                            with connect() as db:
                                db.execute("SET LOCAL lock_timeout = '100ms'")
                                db.execute(sql, (self.fixture.user,))
                    self.assertFalse(future.done())
                    release.set()
                    self.assertEqual(future.result(timeout=5).status_code, 200)
            finally:
                release.set()
        self.assertEqual(self.reader_snapshot()["torneo"]["revision"], 2)
