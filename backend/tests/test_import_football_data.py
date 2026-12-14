"""Importer tests against PostgreSQL, with football-data.org responses faked."""

import unittest
from copy import deepcopy
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient

from app.auth import password_hasher
from app.database import connect
from app.football_data import FootballDataClient
from app.import_football_data import (
    DEMO_ORGANIZER_EMAIL,
    _crest_url,
    build_plan,
    import_competition,
    match_id,
    save_plan,
    tournament_id,
)
from app.main import app
from app.seed_demo import DEMO_TOURNAMENT_ID
try:  # `unittest discover -s tests` puts tests/ on the path; `-m unittest tests.x` does not.
    from test_football_data import ARS, CHE, FAKE_KEY, LIV, ScriptedOpener, match, ok, team
except ImportError:
    from tests.test_football_data import ARS, CHE, FAKE_KEY, LIV, ScriptedOpener, match, ok, team

# A code that real football-data.org never uses, so a test never collides with real imports.
COMPETITION = "ZZ"
SEASON = 2099
TOURNAMENT_ID = tournament_id(COMPETITION, SEASON)


def payload():
    return {
        "competition": {"name": "Liga de Prueba"},
        "season": {"startDate": "2099-08-01", "endDate": "2100-05-30"},
        "matches": [
            match(2001, 1, ARS, CHE, date="2099-08-10T19:00:00Z"),
            match(2002, 1, LIV, team(70, "Everton", "EVE"), date="2099-08-10T21:00:00Z"),
            match(2003, 2, CHE, LIV, date="2099-08-17T19:00:00Z"),
        ],
    }


CREST = "https://crests.football-data.org/{}.png"


def with_crests(data, crests):
    """Copy of the payload where each team id in `crests` gets that crest value."""
    data = deepcopy(data)
    for item in data["matches"]:
        for side in ("homeTeam", "awayTeam"):
            if item[side]["id"] in crests:
                item[side]["crest"] = crests[item[side]["id"]]
    return data


def fake_client(data):
    return FootballDataClient(
        FAKE_KEY, opener=ScriptedOpener(ok(data)), sleep=lambda s: None, min_interval=0
    )


class ImportFootballDataTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(self.client.close)
        suffix = uuid4().hex[:8]
        self.password = f"Pass-{suffix}!"
        self.organizer = self._create_user(f"org-{suffix}@example.com", "organizador")
        self.participant = self._create_user(f"part-{suffix}@example.com", "participante")
        self.addCleanup(self.cleanup)
        self.demo_before = self._demo_counts()

    def _create_user(self, email, role):
        with connect() as db:
            user_id = db.execute(
                """INSERT INTO usuarios (correo, nombre, contrasena_hash, rol)
                   VALUES (%s, %s, %s, %s) RETURNING id""",
                (email, "Usuario Prueba", password_hasher.hash(self.password), role),
            ).fetchone()[0]
        return {"id": user_id, "email": email}

    def _demo_counts(self):
        with connect() as db:
            return db.execute(
                """SELECT (SELECT count(*) FROM equipos WHERE torneo_id = %(t)s),
                          (SELECT count(*) FROM partidos WHERE torneo_id = %(t)s),
                          (SELECT revision FROM torneos WHERE id = %(t)s)""",
                {"t": DEMO_TOURNAMENT_ID},
            ).fetchone()

    def cleanup(self):
        with connect() as db:
            db.execute("DELETE FROM sesiones WHERE usuario_id = ANY(%s)",
                       ([self.organizer["id"], self.participant["id"]],))
            db.execute("DELETE FROM partidos WHERE torneo_id = %s", (TOURNAMENT_ID,))
            db.execute("DELETE FROM jornadas WHERE torneo_id = %s", (TOURNAMENT_ID,))
            db.execute("DELETE FROM equipos WHERE torneo_id = %s", (TOURNAMENT_ID,))
            db.execute("DELETE FROM torneo_miembros WHERE torneo_id = %s", (TOURNAMENT_ID,))
            db.execute("DELETE FROM torneos WHERE id = %s", (TOURNAMENT_ID,))
            for user in (self.organizer, self.participant):
                db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (user["id"],))
                db.execute("DELETE FROM usuarios WHERE id = %s", (user["id"],))

    def _login(self, user):
        response = self.client.post(
            "/api/v1/auth/login", json={"correo": user["email"], "contrasena": self.password}
        )
        self.assertEqual(response.status_code, 200, response.text)
        return {"Authorization": f"Bearer {response.json()['token']}"}

    def _import(self, data=None, members=None):
        emails = [u["email"] for u in (members if members is not None else [self.organizer, self.participant])]
        return import_competition(fake_client(data or payload()), COMPETITION, SEASON, emails)

    def _rows(self, query, params=()):
        with connect() as db:
            return db.execute(query, params).fetchall()

    def test_import_loads_tournament_teams_rounds_and_scheduled_matches(self):
        result = self._import()
        self.assertEqual(result.matches_added, 3)
        self.assertEqual(self._rows("SELECT nombre, revision FROM torneos WHERE id = %s", (TOURNAMENT_ID,)),
                         [("Liga de Prueba 2099/2100", 1)])
        self.assertEqual(self._rows("SELECT count(*) FROM equipos WHERE torneo_id = %s", (TOURNAMENT_ID,))[0][0], 4)
        self.assertEqual(self._rows("SELECT numero FROM jornadas WHERE torneo_id = %s ORDER BY 1", (TOURNAMENT_ID,)),
                         [(1,), (2,)])
        states = self._rows(
            """SELECT DISTINCT estado, goles_local, goles_visitante, version
               FROM partidos WHERE torneo_id = %s""", (TOURNAMENT_ID,))
        self.assertEqual(states, [("programado", None, None, 1)])

    def test_rerunning_does_not_duplicate_or_bump_the_revision(self):
        self._import()
        again = self._import()
        self.assertEqual((again.matches_added, again.teams_changed, again.matches_rescheduled), (0, 0, 0))
        self.assertEqual(again.revision, 1)
        self.assertEqual(self._rows("SELECT count(*) FROM equipos WHERE torneo_id = %s", (TOURNAMENT_ID,))[0][0], 4)
        self.assertEqual(self._rows("SELECT count(*) FROM partidos WHERE torneo_id = %s", (TOURNAMENT_ID,))[0][0], 3)
        self.assertEqual(self._rows("SELECT count(*) FROM torneo_miembros WHERE torneo_id = %s", (TOURNAMENT_ID,))[0][0], 2)

    def test_confirmed_score_is_never_overwritten_by_a_later_import(self):
        self._import()
        confirmed = match_id(COMPETITION, SEASON, 2001)
        headers = self._login(self.organizer)
        saved = self.client.put(
            f"/api/v1/torneos/{TOURNAMENT_ID}/partidos/{confirmed}/resultado",
            headers=headers,
            json={"goles_local": 2, "goles_visitante": 1, "version_esperada": 1},
        )
        self.assertEqual(saved.status_code, 200, saved.text)
        before = self._rows(
            "SELECT estado, goles_local, goles_visitante, version, inicio_en, actualizado_en FROM partidos WHERE id = %s",
            (confirmed,),
        )

        # The provider now reports another kickoff and a different score for that match.
        changed = deepcopy(payload())
        changed["matches"][0]["utcDate"] = "2099-08-12T10:00:00Z"
        changed["matches"][0]["status"] = "FINISHED"
        changed["matches"][0]["score"] = {"fullTime": {"home": 9, "away": 9}}
        self._import(changed)

        after = self._rows(
            "SELECT estado, goles_local, goles_visitante, version, inicio_en, actualizado_en FROM partidos WHERE id = %s",
            (confirmed,),
        )
        self.assertEqual(before, after)
        self.assertEqual(after[0][:4], ("finalizado", 2, 1, 2))

    def test_a_scheduled_match_only_gets_its_new_kickoff_and_the_revision_moves(self):
        self._import()
        changed = deepcopy(payload())
        changed["matches"][2]["utcDate"] = "2099-08-18T15:30:00Z"
        changed["matches"][2]["status"] = "FINISHED"
        changed["matches"][2]["score"] = {"fullTime": {"home": 4, "away": 4}}
        result = self._import(changed)
        self.assertEqual(result.matches_rescheduled, 1)
        self.assertEqual(result.revision, 2)
        row = self._rows(
            "SELECT to_char(inicio_en AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI'), estado, goles_local, version "
            "FROM partidos WHERE id = %s", (match_id(COMPETITION, SEASON, 2003),))
        self.assertEqual(row, [("2099-08-18 15:30", "programado", None, 1)])

    def test_new_fixtures_added_later_are_inserted_without_touching_existing_ones(self):
        self._import()
        grown = deepcopy(payload())
        grown["matches"].append(match(2004, 3, ARS, LIV, date="2099-08-24T19:00:00Z"))
        result = self._import(grown)
        self.assertEqual((result.matches_added, result.revision), (1, 2))
        self.assertEqual(self._rows("SELECT count(*) FROM partidos WHERE torneo_id = %s", (TOURNAMENT_ID,))[0][0], 4)

    def _crests(self):
        return dict(self._rows(
            "SELECT codigo, escudo_url FROM equipos WHERE torneo_id = %s", (TOURNAMENT_ID,)))

    def test_crests_are_stored_and_teams_without_one_stay_null(self):
        self._import(with_crests(payload(), {57: CREST.format(57), 61: CREST.format(61)}))
        self.assertEqual(self._crests(), {
            "ARS": CREST.format(57), "CHE": CREST.format(61), "LIV": None, "EVE": None})

    def test_crests_from_other_hosts_or_without_https_are_rejected(self):
        self._import(with_crests(payload(), {
            57: "http://crests.football-data.org/57.png",
            61: "https://evil.example.com/61.png",
            64: "https://crests.football-data.org.evil.com/64.png",
            70: "https://user@crests.football-data.org/70.png",
        }))
        self.assertEqual(set(self._crests().values()), {None})

    def test_rerunning_with_crests_fills_an_already_imported_tournament(self):
        self._import()
        self.assertEqual(set(self._crests().values()), {None})
        with_urls = with_crests(payload(), {57: CREST.format(57), 61: CREST.format(61)})
        result = self._import(with_urls)
        self.assertEqual((result.teams_changed, result.revision), (2, 2))
        self.assertEqual(self._crests()["ARS"], CREST.format(57))
        again = self._import(with_urls)
        self.assertEqual((again.teams_changed, again.matches_added, again.revision), (0, 0, 2))
        self.assertEqual(self._rows("SELECT count(*) FROM equipos WHERE torneo_id = %s", (TOURNAMENT_ID,))[0][0], 4)

    def test_a_changed_crest_is_updated_and_a_missing_one_keeps_the_stored_url(self):
        self._import(with_crests(payload(), {57: CREST.format(57)}))
        result = self._import(with_crests(payload(), {57: CREST.format("57-new")}))
        self.assertEqual((result.teams_changed, result.revision), (1, 2))
        self.assertEqual(self._crests()["ARS"], CREST.format("57-new"))
        dropped = self._import(payload())
        self.assertEqual((dropped.teams_changed, dropped.revision), (0, 2))
        self.assertEqual(self._crests()["ARS"], CREST.format("57-new"))

    def test_importing_crests_keeps_confirmed_scores(self):
        self._import()
        confirmed = match_id(COMPETITION, SEASON, 2001)
        saved = self.client.put(
            f"/api/v1/torneos/{TOURNAMENT_ID}/partidos/{confirmed}/resultado",
            headers=self._login(self.organizer),
            json={"goles_local": 2, "goles_visitante": 1, "version_esperada": 1},
        )
        self.assertEqual(saved.status_code, 200, saved.text)
        self._import(with_crests(payload(), {57: CREST.format(57)}))
        self.assertEqual(
            self._rows("SELECT estado, goles_local, goles_visitante, version FROM partidos WHERE id = %s",
                       (confirmed,)),
            [("finalizado", 2, 1, 2)])

    def test_the_snapshot_exposes_the_crest_and_null_when_missing(self):
        self._import(with_crests(payload(), {57: CREST.format(57)}))
        response = self.client.get(
            f"/api/v1/torneos/{TOURNAMENT_ID}/snapshot", headers=self._login(self.participant))
        self.assertEqual(response.status_code, 200, response.text)
        crests = {t["codigo"]: t["escudo_url"] for t in response.json()["equipos"]}
        self.assertEqual(crests, {"ARS": CREST.format(57), "CHE": None, "LIV": None, "EVE": None})

    def test_the_database_rejects_a_non_https_crest(self):
        self._import()
        with self.assertRaises(psycopg.errors.CheckViolation):
            with connect() as db:
                db.execute("UPDATE equipos SET escudo_url = 'http://x.test/a.png' WHERE torneo_id = %s",
                           (TOURNAMENT_ID,))

    def test_members_see_the_tournament_and_non_members_do_not(self):
        self._import(members=[self.participant])
        member = self.client.get("/api/v1/torneos", headers=self._login(self.participant))
        self.assertIn(str(TOURNAMENT_ID), [t["id"] for t in member.json()["torneos"]])
        outsider = self.client.get("/api/v1/torneos", headers=self._login(self.organizer))
        self.assertNotIn(str(TOURNAMENT_ID), [t["id"] for t in outsider.json()["torneos"]])

    def test_an_unknown_member_aborts_without_creating_anything(self):
        plan = build_plan(payload(), COMPETITION, SEASON)
        with self.assertRaises(ValueError) as caught:
            save_plan(plan, [self.organizer["email"], f"nadie-{uuid4().hex[:6]}@example.com"])
        self.assertIn("No existe la cuenta", str(caught.exception))
        self.assertEqual(self._rows("SELECT count(*) FROM torneos WHERE id = %s", (TOURNAMENT_ID,))[0][0], 0)

    def test_the_importer_never_creates_accounts(self):
        before = self._rows("SELECT count(*) FROM usuarios")[0][0]
        self._import()
        self.assertEqual(self._rows("SELECT count(*) FROM usuarios")[0][0], before)
        self.assertEqual(DEMO_ORGANIZER_EMAIL, "organizador@modotorneo.ec")

    def test_the_demo_tournament_is_untouched(self):
        self._import()
        self.assertEqual(self._demo_counts(), self.demo_before)

    def test_imported_data_goes_through_the_api_and_the_organizer_can_register_a_score(self):
        self._import()
        org = self._login(self.organizer)
        part = self._login(self.participant)
        snapshot = self.client.get(f"/api/v1/torneos/{TOURNAMENT_ID}/snapshot", headers=part)
        self.assertEqual(snapshot.status_code, 200, snapshot.text)
        body = snapshot.json()
        self.assertEqual(len(body["equipos"]), 4)
        matches = [m for r in body["jornadas"] for m in r["partidos"]]
        self.assertEqual(len(matches), 3)
        target = str(match_id(COMPETITION, SEASON, 2002))
        listed = next(m for m in matches if m["id"] == target)
        self.assertEqual((listed["estado"], listed["goles_local"], listed["version"]), ("programado", None, 1))

        denied = self.client.put(
            f"/api/v1/torneos/{TOURNAMENT_ID}/partidos/{target}/resultado",
            headers=part, json={"goles_local": 1, "goles_visitante": 0, "version_esperada": 1},
        )
        self.assertEqual(denied.status_code, 403)
        saved = self.client.put(
            f"/api/v1/torneos/{TOURNAMENT_ID}/partidos/{target}/resultado",
            headers=org, json={"goles_local": 1, "goles_visitante": 0, "version_esperada": 1},
        )
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json()["partido"]["version"], 2)
        self.assertEqual(saved.json()["revision_torneo"], 2)


if __name__ == "__main__":
    unittest.main()


class CrestUrlTests(unittest.TestCase):
    def test_only_https_urls_on_the_crest_host_are_accepted(self):
        good = "https://crests.football-data.org/PL.png"
        self.assertEqual(_crest_url(good), good)
        self.assertEqual(_crest_url(f"  {good} "), good)
        self.assertEqual(_crest_url("https://crests.football-data.org/ARS.svg"),
                         "https://crests.football-data.org/ARS.svg")
        for bad in (None, "", 42, "crests.football-data.org/a.png", "http://crests.football-data.org/a.png",
                    "ftp://crests.football-data.org/a.png", "https://crests.football-data.org/",
                    "https://crests.football-data.org:8443/a.png", "https://evil.com/a.png",
                    "https://crests.football-data.org.evil.com/a.png", "javascript:alert(1)",
                    "https://crests.football-data.org/a b.png", "https://a@crests.football-data.org/a.png",
                    "https://crests.football-data.org/" + "a" * 300):
            self.assertIsNone(_crest_url(bad), bad)
