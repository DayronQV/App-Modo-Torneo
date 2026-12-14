import logging
import unittest
from unittest.mock import MagicMock, patch

import psycopg
from fastapi.testclient import TestClient

from app import main as main_module
from app.main import app


class DiagnosticsLoggingTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(self.client.close)
        main_module._db_degraded = False

    def test_health_logs_outage_and_recovery(self):
        fake_conn = MagicMock()
        fake_conn.__enter__.return_value = fake_conn
        fake_conn.__exit__.return_value = False

        with self.assertLogs("app.main", level=logging.INFO) as captured:
            with patch("app.main.connect", side_effect=psycopg.OperationalError("down")):
                down = self.client.get("/health")
                self.assertEqual(down.status_code, 503)

            with patch("app.main.connect", return_value=fake_conn):
                recovered = self.client.get("/health")
                self.assertEqual(recovered.status_code, 200)

        joined = "\n".join(captured.output)
        self.assertIn("No se pudo verificar PostgreSQL", joined)
        self.assertIn("Comunicación con PostgreSQL restablecida", joined)
        self.assertIn("http method=GET path=/health status=503", joined)
        self.assertIn("http method=GET path=/health status=200", joined)

    def test_error_logs_exclude_bearer_tokens_and_passwords(self):
        secret_token = "super-secret-opaque-token-123456"
        secret_password = "MiPasswordPrivada987!"

        with self.assertLogs("app", level=logging.INFO) as captured:
            unauthorized = self.client.get(
                "/api/v1/auth/session",
                headers={"Authorization": f"Bearer {secret_token}"},
            )
            # Without DB or with invalid token, ensure 401 or 503 never logs the token
            self.assertIn(unauthorized.status_code, (401, 503))

            invalid_login = self.client.post(
                "/api/v1/auth/login",
                json={"correo": "", "contrasena": secret_password},
            )
            self.assertEqual(invalid_login.status_code, 422)

        joined = "\n".join(captured.output)
        self.assertNotIn(secret_token, joined)
        self.assertNotIn(secret_password, joined)
        self.assertIn("validation_error method=POST path=/api/v1/auth/login status=422", joined)
