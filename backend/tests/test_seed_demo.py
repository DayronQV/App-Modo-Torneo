import unittest
from uuid import uuid4

from fastapi.testclient import TestClient

from app.database import connect
from app.main import app
from app.seed_demo import (
    DEMO_MATCHES,
    DEMO_SCHEDULED_MATCH_ID,
    DEMO_TEAMS,
    DEMO_TOURNAMENT_ID,
    seed_demo_tournament,
)


class SeedDemoTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(self.client.close)
        suffix = uuid4().hex[:8]
        self.org_email = f"org-{suffix}@example.com"
        self.part_email = f"part-{suffix}@example.com"
        self.org_password = f"OrgPass-{suffix}!"
        self.part_password = f"PartPass-{suffix}!"
        self.created_users = []
        self.preexisting_tournament = self._tournament_exists()
        self.addCleanup(self.cleanup)

    def _tournament_exists(self) -> bool:
        with connect() as db:
            row = db.execute(
                "SELECT 1 FROM torneos WHERE id = %s",
                (DEMO_TOURNAMENT_ID,),
            ).fetchone()
            return row is not None

    def cleanup(self):
        with connect() as db:
            for user_id in self.created_users:
                db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (user_id,))
                db.execute("DELETE FROM usuarios WHERE id = %s", (user_id,))
            if not self.preexisting_tournament:
                db.execute("DELETE FROM partidos WHERE torneo_id = %s", (DEMO_TOURNAMENT_ID,))
                db.execute("DELETE FROM jornadas WHERE torneo_id = %s", (DEMO_TOURNAMENT_ID,))
                db.execute("DELETE FROM equipos WHERE torneo_id = %s", (DEMO_TOURNAMENT_ID,))
                db.execute("DELETE FROM torneo_miembros WHERE torneo_id = %s", (DEMO_TOURNAMENT_ID,))
                db.execute("DELETE FROM torneos WHERE id = %s", (DEMO_TOURNAMENT_ID,))

    def _login(self, email: str, password: str) -> dict[str, str]:
        response = self.client.post(
            "/api/v1/auth/login",
            json={"correo": email, "contrasena": password},
        )
        self.assertEqual(response.status_code, 200, response.text)
        return {"Authorization": f"Bearer {response.json()['token']}"}

    def test_seed_is_idempotent_and_supports_organizer_to_participant_flow(self):
        first = seed_demo_tournament(
            organizer_email=self.org_email,
            organizer_name="Organizador Prueba",
            organizer_password=self.org_password,
            participant_email=self.part_email,
            participant_name="Participante Prueba",
            participant_password=self.part_password,
        )
        self.created_users.extend([first["organizador_id"], first["participante_id"]])

        # Re-ejecutar no debe duplicar ni fallar.
        second = seed_demo_tournament(
            organizer_email=self.org_email,
            organizer_name="Organizador Prueba",
            organizer_password=self.org_password,
            participant_email=self.part_email,
            participant_name="Participante Prueba",
            participant_password=self.part_password,
        )
        self.assertEqual(first, second)

        org_headers = self._login(self.org_email, self.org_password)
        part_headers = self._login(self.part_email, self.part_password)

        # Ambas cuentas listan y descargan el snapshot del torneo.
        for headers in (org_headers, part_headers):
            catalog = self.client.get("/api/v1/torneos", headers=headers)
            self.assertEqual(catalog.status_code, 200, catalog.text)
            ids = [t["id"] for t in catalog.json()["torneos"]]
            self.assertIn(str(DEMO_TOURNAMENT_ID), ids)

            snap = self.client.get(f"/api/v1/torneos/{DEMO_TOURNAMENT_ID}/snapshot", headers=headers)
            self.assertEqual(snap.status_code, 200, snap.text)
            body = snap.json()
            self.assertEqual(len(body["equipos"]), len(DEMO_TEAMS))
            matches = [m for r in body["jornadas"] for m in r["partidos"]]
            self.assertEqual(len(matches), len(DEMO_MATCHES))

        # Verificar partido programado con goles nulos y version 1.
        detail = self.client.get(
            f"/api/v1/torneos/{DEMO_TOURNAMENT_ID}/partidos/{DEMO_SCHEDULED_MATCH_ID}",
            headers=part_headers,
        )
        self.assertEqual(detail.status_code, 200)
        scheduled = detail.json()["partido"]
        if not self.preexisting_tournament:
            self.assertEqual(scheduled["estado"], "programado")
            self.assertIsNone(scheduled["goles_local"])
            self.assertIsNone(scheduled["goles_visitante"])
            self.assertEqual(scheduled["version"], 1)

            # Participante no puede registrar marcador.
            forbidden = self.client.put(
                f"/api/v1/torneos/{DEMO_TOURNAMENT_ID}/partidos/{DEMO_SCHEDULED_MATCH_ID}/resultado",
                headers=part_headers,
                json={"goles_local": 2, "goles_visitante": 0, "version_esperada": 1},
            )
            self.assertEqual(forbidden.status_code, 403)
            self.assertEqual(forbidden.json()["error"]["codigo"], "PERMISO_DENEGADO")

            # Organizador registra marcador y participante ve el cambio al refrescar.
            saved = self.client.put(
                f"/api/v1/torneos/{DEMO_TOURNAMENT_ID}/partidos/{DEMO_SCHEDULED_MATCH_ID}/resultado",
                headers=org_headers,
                json={"goles_local": 2, "goles_visitante": 0, "version_esperada": 1},
            )
            self.assertEqual(saved.status_code, 200, saved.text)
            self.assertEqual(saved.json()["partido"]["estado"], "finalizado")
            self.assertEqual(saved.json()["partido"]["version"], 2)

            # Re-ejecutar seed_demo no sobrescribe el marcador ya confirmado.
            seed_demo_tournament(
                organizer_email=self.org_email,
                organizer_name="Organizador Prueba",
                organizer_password=self.org_password,
                participant_email=self.part_email,
                participant_name="Participante Prueba",
                participant_password=self.part_password,
            )

            refreshed = self.client.get(
                f"/api/v1/torneos/{DEMO_TOURNAMENT_ID}/snapshot",
                headers=part_headers,
            ).json()
            updated_match = next(
                m for r in refreshed["jornadas"] for m in r["partidos"]
                if m["id"] == str(DEMO_SCHEDULED_MATCH_ID)
            )
            self.assertEqual(updated_match["estado"], "finalizado")
            self.assertEqual(updated_match["goles_local"], 2)
            self.assertEqual(updated_match["goles_visitante"], 0)
            self.assertEqual(updated_match["version"], 2)
