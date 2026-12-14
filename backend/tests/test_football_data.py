"""Client and mapping tests for football-data.org. Never calls the real API."""

import io
import json
import unittest
import urllib.error
from contextlib import redirect_stderr, redirect_stdout

from app.football_data import (
    BASE_URL,
    FootballDataClient,
    FootballDataError,
    _NoRedirect,
    read_api_key,
)
from app.import_football_data import build_plan, match_id, team_id, tournament_id

FAKE_KEY = "fake-key-for-tests-0000"


class FakeResponse:
    def __init__(self, body: bytes, headers: dict | None = None):
        self._body = body
        self.headers = headers or {}

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def ok(payload: dict, headers: dict | None = None):
    return FakeResponse(json.dumps(payload).encode(), headers)


def http_error(status: int, headers: dict | None = None):
    return urllib.error.HTTPError(BASE_URL, status, "error", headers or {}, io.BytesIO(b"{}"))


class ScriptedOpener:
    """Returns or raises the scripted items in order and records every request."""

    def __init__(self, *script):
        self.script = list(script)
        self.requests = []

    def __call__(self, request, timeout=None):
        self.requests.append((request, timeout))
        item = self.script.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item


class Clock:
    def __init__(self):
        self.now = 1000.0
        self.sleeps = []

    def time(self):
        return self.now

    def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.now += seconds


def make_client(*script, **options):
    clock = Clock()
    opener = ScriptedOpener(*script)
    client = FootballDataClient(
        FAKE_KEY, opener=opener, sleep=clock.sleep, clock=clock.time, **options
    )
    return client, opener, clock


class ClientTests(unittest.TestCase):
    def test_sends_token_header_to_the_v4_endpoint_with_a_timeout(self):
        client, opener, _ = make_client(ok({"matches": []}))
        client.get_matches("PL", 2025)
        request, timeout = opener.requests[0]
        self.assertEqual(request.full_url, f"{BASE_URL}/competitions/PL/matches?season=2025")
        self.assertEqual(request.get_header("X-auth-token"), FAKE_KEY)
        self.assertGreater(timeout, 0)

    def test_rejects_invalid_competition_and_season_before_calling(self):
        client, opener, _ = make_client()
        for code, season in (("pl", 2025), ("PL/../x", 2025), ("", 2025), ("PL", 25)):
            with self.assertRaises(FootballDataError):
                client.get_matches(code, season)
        self.assertEqual(opener.requests, [])

    def test_spaces_consecutive_calls_with_the_minimum_interval(self):
        client, _, clock = make_client(ok({}), ok({}))
        client.get_matches("PL", 2025)
        client.get_matches("PD", 2025)
        self.assertEqual(len(clock.sleeps), 1)
        self.assertGreaterEqual(clock.sleeps[0], 6)

    def test_waits_for_the_window_reset_when_no_calls_are_left(self):
        headers = {"X-Requests-Available-Minute": "0", "X-RequestCounter-Reset": "20"}
        client, _, clock = make_client(ok({}, headers), ok({}), min_interval=0)
        client.get_matches("PL", 2025)
        client.get_matches("PD", 2025)
        self.assertEqual(clock.sleeps, [21])

    def test_retries_a_429_honoring_the_wait_headers(self):
        client, opener, clock = make_client(
            http_error(429, {"X-RequestCounter-Reset": "30"}),
            http_error(429, {"Retry-After": "10"}),
            ok({"matches": []}),
            min_interval=0,
        )
        self.assertEqual(client.get_matches("PL", 2025), {"matches": []})
        self.assertEqual(len(opener.requests), 3)
        self.assertEqual(clock.sleeps, [31, 11])

    def test_gives_up_after_the_retries_on_persistent_429(self):
        client, opener, _ = make_client(
            http_error(429), http_error(429), http_error(429), min_interval=0
        )
        with self.assertRaises(FootballDataError) as caught:
            client.get_matches("PL", 2025)
        self.assertEqual(caught.exception.status, 429)
        self.assertEqual(len(opener.requests), 3)

    def test_each_error_status_has_a_clear_message_without_the_key(self):
        expected = {400: "400", 401: "401", 403: "403", 404: "404", 500: "500", 503: "503"}
        for status, marker in expected.items():
            client, _, _ = make_client(http_error(status, {"X-Auth-Token": FAKE_KEY}))
            with self.assertRaises(FootballDataError) as caught:
                client.get_matches("PL", 2025)
            message = str(caught.exception)
            self.assertIn(marker, message)
            self.assertNotIn(FAKE_KEY, message)
            self.assertEqual(caught.exception.status, status)

    def test_5xx_is_not_retried(self):
        client, opener, _ = make_client(http_error(503), ok({}))
        with self.assertRaises(FootballDataError):
            client.get_matches("PL", 2025)
        self.assertEqual(len(opener.requests), 1)

    def test_network_failures_are_reported_without_internal_details(self):
        for failure in (
            urllib.error.URLError(f"cannot reach host with {FAKE_KEY}"),
            TimeoutError(f"timed out {FAKE_KEY}"),
            ConnectionResetError(FAKE_KEY),
        ):
            client, _, _ = make_client(failure)
            with self.assertRaises(FootballDataError) as caught:
                client.get_matches("PL", 2025)
            self.assertNotIn(FAKE_KEY, str(caught.exception))
            self.assertIsNone(caught.exception.__cause__)

    def test_invalid_json_is_a_clear_error(self):
        client, _, _ = make_client(FakeResponse(b"<html>not json</html>"))
        with self.assertRaises(FootballDataError):
            client.get_matches("PL", 2025)

    def test_never_follows_redirects(self):
        self.assertIsNone(_NoRedirect().redirect_request(None, None, 302, "Found", {}, "https://evil"))

    def test_logs_and_output_never_contain_the_key(self):
        lines = []
        client, _, _ = make_client(http_error(429), ok({"matches": []}), log=lines.append)
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            client.get_matches("PL", 2025)
        self.assertTrue(lines)
        self.assertNotIn(FAKE_KEY, "\n".join(lines) + out.getvalue() + err.getvalue())

    def test_api_key_comes_only_from_the_environment(self):
        self.assertEqual(read_api_key({"FOOTBALL_DATA_API_KEY": f" {FAKE_KEY} "}), FAKE_KEY)
        for environ in ({}, {"FOOTBALL_DATA_API_KEY": ""}, {"FOOTBALL_DATA_API_KEY": "cambiar-por-tu-clave"}):
            with self.assertRaises(FootballDataError) as caught:
                read_api_key(environ)
            self.assertIn("FOOTBALL_DATA_API_KEY", str(caught.exception))


def team(external_id, name, tla="X"):
    return {"id": external_id, "name": f"{name} FC", "shortName": name, "tla": tla}


def match(external_id, matchday, home, away, date="2025-08-15T19:00:00Z", status="TIMED"):
    return {
        "id": external_id,
        "utcDate": date,
        "status": status,
        "matchday": matchday,
        "homeTeam": home,
        "awayTeam": away,
        "score": {"fullTime": {"home": 3, "away": 0}},
    }


ARS, CHE, LIV = team(57, "Arsenal", "ARS"), team(61, "Chelsea", "CHE"), team(64, "Liverpool", "LIV")


def sample_payload():
    return {
        "competition": {"name": "Premier League", "code": "PL"},
        "season": {"startDate": "2025-08-15", "endDate": "2026-05-24"},
        "matches": [
            match(1001, 1, ARS, CHE),
            match(1002, 1, LIV, ARS, status="FINISHED"),
            match(1003, 2, CHE, LIV, date="2025-08-22T14:00:00+00:00"),
            match(1004, 3, {"id": None, "name": None}, ARS),
            match(1005, 3, CHE, ARS, date=None),
            match(1006, None, CHE, ARS),
        ],
    }


class MappingTests(unittest.TestCase):
    def test_maps_tournament_teams_rounds_and_matches(self):
        plan = build_plan(sample_payload(), "PL", 2025)
        self.assertEqual(plan.tournament_name, "Premier League 2025/2026")
        self.assertEqual(plan.tournament_id, tournament_id("PL", 2025))
        self.assertEqual([t.code for t in plan.teams], ["ARS", "CHE", "LIV"])
        self.assertEqual([t.name for t in plan.teams], ["Arsenal", "Chelsea", "Liverpool"])
        self.assertEqual(plan.rounds, [1, 2])
        self.assertEqual(len(plan.matches), 3)
        first = plan.matches[0]
        self.assertEqual(first.id, match_id("PL", 2025, 1001))
        self.assertEqual(first.local_id, team_id("PL", 2025, 57))
        self.assertEqual(first.visitante_id, team_id("PL", 2025, 61))
        self.assertEqual(first.inicio_en.utcoffset().total_seconds(), 0)

    def test_matches_without_teams_date_or_round_are_skipped_and_counted(self):
        plan = build_plan(sample_payload(), "PL", 2025)
        self.assertEqual(
            plan.skipped, {"equipos aún sin definir": 1, "sin fecha": 1, "sin jornada": 1}
        )

    def test_ids_are_deterministic_and_scoped_by_competition_and_season(self):
        self.assertEqual(build_plan(sample_payload(), "PL", 2025), build_plan(sample_payload(), "PL", 2025))
        self.assertNotEqual(tournament_id("PL", 2025), tournament_id("PL", 2024))
        self.assertNotEqual(tournament_id("PL", 2025), tournament_id("PD", 2025))
        self.assertNotEqual(team_id("PL", 2025, 57), team_id("CL", 2025, 57))
        self.assertNotEqual(match_id("PL", 2025, 1), match_id("PL", 2024, 1))

    def test_codes_are_valid_unique_and_have_a_fallback(self):
        payload = {
            "matches": [
                match(1, 1, team(1, "Alpha", "ABC"), team(2, "Beta", "ABC")),
                match(2, 1, team(3, "Ñandú Club", None), team(4, "FC Zeta-1", "zé t")),
            ]
        }
        plan = build_plan(payload, "XX", 2025)
        codes = [t.code for t in plan.teams]
        self.assertEqual(len(set(codes)), 4)
        self.assertEqual(codes[:2], ["ABC", "ABC2"])
        for code in codes:
            self.assertRegex(code, r"^[A-Z0-9]+$")

    def test_single_year_seasons_use_one_year_in_the_name(self):
        payload = sample_payload()
        payload["season"] = {"startDate": "2026-06-11", "endDate": "2026-07-19"}
        payload["competition"] = {"name": "FIFA World Cup"}
        self.assertEqual(build_plan(payload, "WC", 2026).tournament_name, "FIFA World Cup 2026")

    def test_the_season_dates_may_come_from_the_matches(self):
        payload = sample_payload()
        payload["matches"][0]["season"] = payload.pop("season")
        self.assertEqual(build_plan(payload, "PL", 2025).tournament_name, "Premier League 2025/2026")

    def test_imported_matches_carry_no_score_or_status_from_the_provider(self):
        plan = build_plan(sample_payload(), "PL", 2025)
        self.assertFalse(hasattr(plan.matches[0], "goles_local"))
        self.assertFalse(hasattr(plan.matches[0], "estado"))

    def test_an_empty_or_malformed_response_is_an_error(self):
        for payload in ({}, {"matches": "x"}, {"matches": []}, {"matches": [match(1, 1, {"id": None}, ARS)]}):
            with self.assertRaises(FootballDataError):
                build_plan(payload, "PL", 2025)


if __name__ == "__main__":
    unittest.main()
