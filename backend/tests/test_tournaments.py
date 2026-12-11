from datetime import datetime, timedelta, timezone
import secrets
import unittest
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient

from app.auth import token_digest
from app.database import connect
from app.main import app
from app import tournament_data
from app.tournament_models import Match, Team
from app.tournaments import calculate_standings


class TournamentTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(self.client.close)
        self.tournament = uuid4()
        self.other = uuid4()
        self.user = uuid4()
        self.teams = [uuid4() for _ in range(4)]
        self.first_match = uuid4()
        self.scheduled_match = uuid4()
        self.token = secrets.token_urlsafe(32)
        self.headers = {"Authorization": f"Bearer {self.token}"}
        self.addCleanup(self.cleanup_data)
        with connect() as db:
            db.execute(
                """INSERT INTO usuarios (id, correo, nombre, contrasena_hash, rol)
                   VALUES (%s, %s, 'Consulta', 'fixture-no-login', 'participante')""",
                (self.user, f"{self.user}@example.com"),
            )
            db.execute(
                "INSERT INTO sesiones (usuario_id, token_hash, expira_en) VALUES (%s, %s, %s)",
                (self.user, token_digest(self.token), datetime.now(timezone.utc) + timedelta(days=7)),
            )
            for tournament in (self.tournament, self.other):
                db.execute("INSERT INTO torneos (id, nombre) VALUES (%s, 'Copa')", (tournament,))
            db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)", (self.tournament, self.user))
            for number in (2, 1):
                db.execute("INSERT INTO jornadas VALUES (%s, %s)", (self.tournament, number))
            for team_id, code in zip(self.teams, ("A", "B", "C", "D")):
                db.execute(
                    "INSERT INTO equipos (id, torneo_id, nombre, codigo) VALUES (%s, %s, %s, %s)",
                    (team_id, self.tournament, code, code),
                )
            db.execute(
                """INSERT INTO partidos (id, torneo_id, jornada, equipo_local_id,
                   equipo_visitante_id, inicio_en, estado, goles_local, goles_visitante)
                   VALUES (%s, %s, 1, %s, %s, now(), 'finalizado', 2, 1)""",
                (self.first_match, self.tournament, *self.teams[:2]),
            )
            db.execute(
                """INSERT INTO partidos (id, torneo_id, jornada, equipo_local_id,
                   equipo_visitante_id, inicio_en) VALUES (%s, %s, 1, %s, %s, now() + interval '1 day')""",
                (self.scheduled_match, self.tournament, *self.teams[2:]),
            )

    def cleanup_data(self):
        with connect() as db:
            db.execute("DELETE FROM partidos WHERE torneo_id IN (%s, %s)", (self.tournament, self.other))
            db.execute("DELETE FROM jornadas WHERE torneo_id = %s", (self.tournament,))
            db.execute("DELETE FROM equipos WHERE torneo_id = %s", (self.tournament,))
            db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (self.user,))
            db.execute("DELETE FROM usuarios WHERE id = %s", (self.user,))
            db.execute("DELETE FROM torneos WHERE id IN (%s, %s)", (self.tournament, self.other))

    def get(self, suffix):
        response = self.client.get(f"/api/v1/torneos/{self.tournament}{suffix}", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_consistent_responses_and_classification(self):
        catalog = self.client.get("/api/v1/torneos", headers=self.headers).json()
        self.assertEqual([row["id"] for row in catalog["torneos"]], [str(self.tournament)])
        snapshot = self.get("/snapshot")
        self.assertEqual(snapshot["torneo"], catalog["torneos"][0])
        self.assertEqual(snapshot["jornadas"], self.get("/calendario")["jornadas"])
        self.assertEqual(snapshot["tabla"], self.get("/tabla")["tabla"])
        self.assertEqual([row["numero"] for row in snapshot["jornadas"]], [1, 2])
        self.assertEqual(snapshot["jornadas"][1]["partidos"], [])
        detail = self.get(f"/partidos/{self.first_match}")["partido"]
        self.assertEqual(snapshot["jornadas"][0]["partidos"][0], detail)
        self.assertEqual(detail["version"], 1)
        self.assertTrue(snapshot["generado_en"].endswith("Z"))
        table = snapshot["tabla"]
        self.assertEqual([row["equipo_id"] for row in table],
                         [str(self.teams[i]) for i in (0, 2, 3, 1)])
        self.assertEqual(table[0]["puntos"], 3)
        self.assertEqual(table[0]["gf"], 2)
        self.assertEqual(table[0]["dg"], 1)
        self.assertEqual(table[1]["pj"], 0)
        self.assertEqual(table[-1]["pp"], 1)

    def test_authentication_and_hidden_foreign_tournaments(self):
        paths = ["", f"/{self.tournament}/calendario", f"/{self.tournament}/tabla",
                 f"/{self.tournament}/snapshot", f"/{self.tournament}/partidos/{self.first_match}"]
        for path in paths:
            response = self.client.get("/api/v1/torneos" + path)
            self.assertEqual(response.status_code, 401)
        for tournament_id in (self.other, uuid4()):
            for suffix in ("/calendario", "/tabla", "/snapshot", f"/partidos/{self.first_match}"):
                response = self.client.get(f"/api/v1/torneos/{tournament_id}{suffix}", headers=self.headers)
                self.assertEqual(response.status_code, 404, response.text)
                self.assertEqual(response.json()["error"]["codigo"], "TORNEO_NO_ENCONTRADO")
        response = self.client.get(
            f"/api/v1/torneos/{self.tournament}/partidos/{uuid4()}", headers=self.headers,
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["error"]["codigo"], "PARTIDO_NO_ENCONTRADO")

    def test_empty_tournament_and_empty_catalog(self):
        with connect() as db:
            db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)", (self.other, self.user))
        snapshot = self.client.get(f"/api/v1/torneos/{self.other}/snapshot", headers=self.headers).json()
        self.assertEqual(snapshot["equipos"], [])
        self.assertEqual(snapshot["jornadas"], [])
        self.assertEqual(snapshot["tabla"], [])
        wrong_tournament = self.client.get(
            f"/api/v1/torneos/{self.other}/partidos/{self.first_match}", headers=self.headers,
        )
        self.assertEqual(wrong_tournament.status_code, 404)
        self.assertEqual(wrong_tournament.json()["error"]["codigo"], "PARTIDO_NO_ENCONTRADO")
        with connect() as db:
            db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (self.user,))
        response = self.client.get("/api/v1/torneos", headers=self.headers)
        self.assertEqual(response.json(), {"torneos": []})

    def test_snapshot_stays_consistent_during_a_concurrent_update(self):
        original = tournament_data.get_teams

        def update_after_snapshot_started(db, tournament_id):
            self.assertTrue(db.read_only)
            with connect() as writer:
                writer.execute("UPDATE torneos SET revision = revision + 1 WHERE id = %s", (tournament_id,))
                writer.execute(
                    "UPDATE partidos SET goles_local = 5, goles_visitante = 0, version = 2 WHERE id = %s",
                    (self.first_match,),
                )
            return original(db, tournament_id)

        with patch("app.tournament_data.get_teams", side_effect=update_after_snapshot_started):
            old = self.get("/snapshot")
        self.assertEqual(old["torneo"]["revision"], 1)
        self.assertEqual(old["jornadas"][0]["partidos"][0]["goles_local"], 2)
        self.assertEqual(old["tabla"][0]["gf"], 2)
        current = self.get("/snapshot")
        self.assertEqual(current["torneo"]["revision"], 2)
        self.assertEqual(current["jornadas"][0]["partidos"][0]["version"], 2)
        self.assertEqual(current["tabla"][0]["gf"], 5)

    def test_dates_are_utc_with_regional_database_settings(self):
        def regional_connection():
            db = connect()
            db.execute("SET TIME ZONE 'America/Guayaquil'")
            db.commit()
            return db

        with patch("app.tournament_data.connect", side_effect=regional_connection):
            detail = self.get(f"/partidos/{self.first_match}")["partido"]
        self.assertTrue(detail["inicio_en"].endswith("Z"))
        self.assertTrue(detail["actualizado_en"].endswith("Z"))

    def test_invalid_identifiers_return_validation_errors(self):
        paths = [f"/no-es-uuid/{suffix}" for suffix in ("calendario", "tabla", "snapshot")]
        paths.extend((f"/no-es-uuid/partidos/{self.first_match}",
                      f"/{self.tournament}/partidos/no-es-uuid"))
        for path in paths:
            with self.subTest(path=path):
                response = self.client.get("/api/v1/torneos" + path, headers=self.headers)
                self.assertEqual(response.status_code, 422)
                self.assertEqual(response.json()["error"]["codigo"], "VALIDACION")

    def test_catalog_order_by_name_and_id(self):
        with connect() as db:
            db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)", (self.other, self.user))
        catalog = self.client.get("/api/v1/torneos", headers=self.headers).json()["torneos"]
        expected = sorted((self.tournament, self.other))
        self.assertEqual([row["id"] for row in catalog], [str(value) for value in expected])
        with connect() as db:
            db.execute("UPDATE torneos SET nombre = 'Zulu' WHERE id = %s", (expected[0],))
            db.execute("UPDATE torneos SET nombre = 'Alpha' WHERE id = %s", (expected[1],))
        catalog = self.client.get("/api/v1/torneos", headers=self.headers).json()["torneos"]
        self.assertEqual([row["id"] for row in catalog], [str(value) for value in reversed(expected)])

    def test_calendar_order_by_date_and_id_in_both_endpoints(self):
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        low, high = sorted((uuid4(), uuid4()))
        early = uuid4()
        with connect() as db:
            for match_id, start in ((self.first_match, base),
                                    (self.scheduled_match, base + timedelta(hours=3))):
                db.execute("UPDATE partidos SET inicio_en = %s WHERE id = %s", (start, match_id))
            for match_id, start in ((high, base + timedelta(hours=2)),
                                    (low, base + timedelta(hours=2)),
                                    (early, base - timedelta(hours=1))):
                db.execute(
                    """INSERT INTO partidos (id, torneo_id, jornada, equipo_local_id,
                       equipo_visitante_id, inicio_en) VALUES (%s, %s, 1, %s, %s, %s)""",
                    (match_id, self.tournament, *self.teams[:2], start),
                )
        expected = [str(value) for value in (early, self.first_match, low, high, self.scheduled_match)]
        for suffix in ("/calendario", "/snapshot"):
            with self.subTest(suffix=suffix):
                rounds = self.get(suffix)["jornadas"]
                self.assertEqual([row["id"] for row in rounds[0]["partidos"]], expected)

    def test_membership_removal_blocks_all_reads_with_existing_session(self):
        self.get("/snapshot")
        with connect() as db:
            db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (self.user,))
        for suffix in ("/calendario", "/tabla", "/snapshot", f"/partidos/{self.first_match}"):
            response = self.client.get(f"/api/v1/torneos/{self.tournament}{suffix}", headers=self.headers)
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.json()["error"]["codigo"], "TORNEO_NO_ENCONTRADO")
        catalog = self.client.get("/api/v1/torneos", headers=self.headers)
        self.assertEqual(catalog.status_code, 200)
        self.assertEqual(catalog.json(), {"torneos": []})

    def test_database_failure_after_authentication_and_recovery(self):
        root = f"/api/v1/torneos/{self.tournament}"
        paths = ["/api/v1/torneos", root + "/calendario", root + "/tabla",
                 root + "/snapshot", root + f"/partidos/{self.first_match}"]
        cases = [(path, "app.tournament_data.connect") for path in paths]
        # También simular un fallo después de leer parte del snapshot.
        cases.append((root + "/snapshot", "app.tournament_data.get_calendar"))
        for path, target in cases:
            with self.subTest(path=path, target=target):
                with self.assertLogs("app.errors", level="WARNING") as logs:
                    with patch(target, side_effect=psycopg.OperationalError("detalle-interno-secreto")):
                        response = self.client.get(path, headers=self.headers)
                self.assertEqual(response.status_code, 503)
                self.assertEqual(response.json()["error"]["codigo"], "SERVICIO_NO_DISPONIBLE")
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.assertNotIn("detalle-interno-secreto", response.text)
                self.assertNotIn("detalle-interno-secreto", "\n".join(logs.output))
                self.assertEqual(self.client.get(path, headers=self.headers).status_code, 200)


class ClassificationTests(unittest.TestCase):
    def test_scoring_and_all_tie_breakers(self):
        teams = [Team(id=uuid4(), nombre=code, codigo=code) for code in ("A", "B", "C", "D")]
        cases = [
            ((1, 0), (9, 9), [0, 2, 3, 1]),  # Puntos antes que goles.
            ((2, 0), (1, 0), [0, 2, 3, 1]),  # Diferencia de goles.
            ((2, 1), (1, 0), [0, 2, 1, 3]),  # Goles a favor.
            ((1, 0), (1, 0), [0, 2, 1, 3]),  # Código ascendente.
        ]
        for first, second, order in cases:
            with self.subTest(first=first, second=second):
                matches = [
                    Match(
                        id=uuid4(), torneo_id=uuid4(), equipo_local_id=teams[index].id,
                        equipo_visitante_id=teams[index + 1].id, jornada=1,
                        inicio_en=datetime.now(timezone.utc), actualizado_en=datetime.now(timezone.utc),
                        estado="finalizado", goles_local=score[0], goles_visitante=score[1], version=1,
                    )
                    for index, score in ((0, first), (2, second))
                ]
                # La entrada inversa evita que el desempate pase por casualidad
                # gracias al orden de inserción en lugar de ordenar por código.
                table = calculate_standings(list(reversed(teams)), matches)
                self.assertEqual([row.equipo_id for row in table], [teams[index].id for index in order])
                self.assertEqual([row.posicion for row in table], [1, 2, 3, 4])
                for row in table:
                    self.assertEqual(row.pj, row.pg + row.pe + row.pp)
                    self.assertEqual(row.puntos, 3 * row.pg + row.pe)

    def test_accumulates_home_away_draws_and_ignores_scheduled_matches(self):
        teams = [Team(id=uuid4(), nombre=code, codigo=code) for code in ("A", "B", "C", "D")]
        now = datetime.now(timezone.utc)
        matches = [
            Match(
                id=uuid4(), torneo_id=uuid4(), equipo_local_id=teams[home].id,
                equipo_visitante_id=teams[away].id, jornada=1, inicio_en=now,
                actualizado_en=now, estado=state, goles_local=gf, goles_visitante=gc, version=1,
            )
            for home, away, state, gf, gc in (
                (0, 1, "finalizado", 2, 1),
                (2, 0, "finalizado", 0, 0),
                (1, 0, "finalizado", 3, 1),
                (3, 0, "programado", None, None),
            )
        ]
        table = calculate_standings(teams, matches)
        self.assertEqual([row.equipo_id for row in table], [teams[i].id for i in (0, 1, 2, 3)])
        expected = (
            (3, 1, 1, 1, 3, 4, -1, 4),
            (2, 1, 0, 1, 4, 3, 1, 3),
            (1, 0, 1, 0, 0, 0, 0, 1),
            (0, 0, 0, 0, 0, 0, 0, 0),
        )
        for row, stats in zip(table, expected):
            self.assertEqual((row.pj, row.pg, row.pe, row.pp, row.gf, row.gc, row.dg, row.puntos), stats)
