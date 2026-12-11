from datetime import datetime, timedelta, timezone
from typing import Annotated
import unittest
from unittest.mock import patch
from uuid import uuid4

from argon2 import PasswordHasher
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
import psycopg

from app.auth import (
    AuthenticatedSession, password_hasher, require_tournament_member,
    require_tournament_organizer, token_digest,
)
from app.database import connect
from app.main import app
from app.create_user import main as create_user


# Endpoints de prueba para verificar dependencias destinadas a las issues #4 y #5.
test_app = FastAPI()
test_app.exception_handlers.update(app.exception_handlers)


@test_app.get("/prueba/torneos/{torneo_id}")
def read_tournament(
    session: Annotated[AuthenticatedSession, Depends(require_tournament_member)],
):
    return {"usuario_id": str(session.usuario.id)}


@test_app.put("/prueba/torneos/{torneo_id}")
def write_tournament(
    session: Annotated[AuthenticatedSession, Depends(require_tournament_organizer)],
):
    return {"usuario_id": str(session.usuario.id)}


class AuthenticationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.password_hash = password_hasher.hash("Una contraseña de prueba")

    def setUp(self):
        self.client = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(self.client.close)
        self.permissions_client = TestClient(test_app, raise_server_exceptions=False)
        self.addCleanup(self.permissions_client.close)
        self.user_ids = []
        self.tournament_ids = []
        self.addCleanup(self.cleanup_data)
        self.email = f"{uuid4()}@example.com"
        with connect() as db:
            self.user_id = db.execute(
                """INSERT INTO usuarios (correo, nombre, contrasena_hash, rol)
                   VALUES (%s, 'Prueba', %s, 'participante') RETURNING id""",
                (self.email, self.password_hash),
            ).fetchone()[0]
            self.user_ids.append(self.user_id)
            self.tournament = db.execute(
                "INSERT INTO torneos (nombre) VALUES ('Prueba autenticacion') RETURNING id"
            ).fetchone()[0]
            self.tournament_ids.append(self.tournament)
            db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)", (self.tournament, self.user_id))

    def cleanup_data(self):
        with connect() as db:
            for user_id in self.user_ids:
                db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (user_id,))
                db.execute("DELETE FROM usuarios WHERE id = %s", (user_id,))
            for tournament_id in self.tournament_ids:
                db.execute("DELETE FROM torneos WHERE id = %s", (tournament_id,))

    def login(self):
        result = self.client.post("/api/v1/auth/login", json={
            "correo": f" {self.email.upper()} ", "contrasena": "Una contraseña de prueba",
        })
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.headers["Cache-Control"], "no-store")
        return result.json()

    def assert_error(self, response, status, code):
        self.assertEqual(response.status_code, status, response.text)
        self.assertEqual(response.json()["error"]["codigo"], code)
        self.assertEqual(set(response.json()["error"]), {"codigo", "mensaje", "detalles"})

    def test_login_validation_and_logout(self):
        before = datetime.now(timezone.utc)
        result = self.login()
        self.assertEqual(set(result), {"token", "tipo_token", "sesion"})
        self.assertGreaterEqual(len(result["token"]), 43)
        self.assertEqual(result["tipo_token"], "Bearer")
        self.assertEqual(result["sesion"]["usuario"]["id"], str(self.user_id))
        expires = datetime.fromisoformat(result["sesion"]["expira_en"])
        offline = datetime.fromisoformat(result["sesion"]["acceso_offline_hasta"])
        self.assertLess(abs((expires - before - timedelta(days=7)).total_seconds()), 10)
        self.assertLess(abs((offline - before - timedelta(hours=48)).total_seconds()), 10)
        with connect() as db:
            stored = db.execute("SELECT token_hash FROM sesiones WHERE usuario_id = %s", (self.user_id,)).fetchone()[0]
        self.assertEqual(stored, token_digest(result["token"]))
        headers = {"Authorization": f"Bearer {result['token']}"}
        current = self.client.get("/api/v1/auth/session", headers=headers)
        self.assertEqual(current.status_code, 200)
        self.assertEqual(current.json()["sesion"]["expira_en"], result["sesion"]["expira_en"])
        logout = self.client.delete("/api/v1/auth/session", headers=headers)
        self.assertEqual(logout.status_code, 204)
        self.assertEqual(logout.content, b"")
        self.assert_error(self.client.get("/api/v1/auth/session", headers=headers), 401, "SESION_INVALIDA")

    def test_incorrect_credentials(self):
        for email in (self.email, "inexistente@example.com"):
            with self.subTest(email=email):
                response = self.client.post("/api/v1/auth/login", json={
                    "correo": email, "contrasena": "Contraseña incorrecta",
                })
                self.assert_error(response, 401, "CREDENCIALES_INVALIDAS")
        with connect() as db:
            self.assertEqual(db.execute(
                "SELECT count(*) FROM sesiones WHERE usuario_id = %s", (self.user_id,)
            ).fetchone()[0], 0)

    def test_missing_and_invalid_token(self):
        for headers in ({}, {"Authorization": "Bearer desconocido"}, {"Authorization": "Basic abc"}):
            self.assert_error(self.client.get("/api/v1/auth/session", headers=headers), 401, "SESION_INVALIDA")

    def test_expired_token_and_offline_limit(self):
        result = self.login()
        headers = {"Authorization": f"Bearer {result['token']}"}
        with connect() as db:
            db.execute(
                """UPDATE sesiones SET expira_en = now() + interval '1 hour'
                   WHERE usuario_id = %s""", (self.user_id,),
            )
        current = self.client.get("/api/v1/auth/session", headers=headers).json()["sesion"]
        self.assertEqual(current["acceso_offline_hasta"], current["expira_en"])
        with connect() as db:
            db.execute(
                """UPDATE sesiones SET creada_en = now() - interval '8 days',
                   expira_en = now() - interval '1 second' WHERE usuario_id = %s""",
                (self.user_id,),
            )
        self.assert_error(self.client.get("/api/v1/auth/session", headers=headers), 401, "SESION_EXPIRADA")

    def test_membership_and_organizer_permissions(self):
        headers = {"Authorization": f"Bearer {self.login()['token']}"}
        path = f"/prueba/torneos/{self.tournament}"
        self.assertEqual(self.permissions_client.get(path, headers=headers).status_code, 200)
        self.assert_error(self.permissions_client.put(path, headers=headers), 403, "PERMISO_DENEGADO")
        self.assert_error(self.permissions_client.get(f"/prueba/torneos/{uuid4()}", headers=headers), 404, "TORNEO_NO_ENCONTRADO")
        with connect() as db:
            db.execute("UPDATE usuarios SET rol = 'organizador' WHERE id = %s", (self.user_id,))
        self.assertEqual(self.permissions_client.put(path, headers=headers).status_code, 200)

    def test_validation_does_not_expose_password(self):
        response = self.client.post("/api/v1/auth/login", json={"contrasena": "secreto-prueba"})
        self.assert_error(response, 422, "VALIDACION")
        self.assertNotIn("secreto-prueba", response.text)
        self.assert_error(self.client.post("/api/v1/auth/login", json={
            "correo": self.email, "contrasena": "",
        }), 422, "VALIDACION")

    def test_database_failure_is_sanitized(self):
        with patch("app.auth.connect", side_effect=psycopg.OperationalError("credencial-interna")):
            response = self.client.post("/api/v1/auth/login", json={
                "correo": self.email, "contrasena": "secreto-prueba",
            })
        self.assert_error(response, 503, "SERVICIO_NO_DISPONIBLE")
        self.assertNotIn("credencial-interna", response.text)

    def test_session_dates_are_utc_with_regional_database_timezone(self):
        headers = {"Authorization": f"Bearer {self.login()['token']}"}

        def regional_connection():
            db = connect()
            db.execute("SET TIME ZONE 'America/Guayaquil'")
            return db

        with patch("app.auth.connect", side_effect=regional_connection):
            response = self.client.get("/api/v1/auth/session", headers=headers)
        self.assertEqual(response.status_code, 200)
        session = response.json()["sesion"]
        for field in ("expira_en", "acceso_offline_hasta"):
            self.assertTrue(session[field].endswith(("Z", "+00:00")), session[field])

    def test_create_user_hashes_password_and_normalizes_email(self):
        email = f"{uuid4()}@example.com"
        args = ["create_user", "--correo", f" {email.upper()} ", "--nombre", "Nueva cuenta",
                "--rol", "organizador"]
        with patch("sys.argv", args), patch("app.create_user.getpass", return_value="Nueva contraseña"), patch("builtins.print"):
            create_user()
        with connect() as db:
            row = db.execute(
                "SELECT id, contrasena_hash, rol FROM usuarios WHERE correo = %s", (email,)
            ).fetchone()
        self.assertIsNotNone(row)
        self.user_ids.append(row[0])
        self.assertTrue(row[1].startswith("$argon2id$"))
        self.assertTrue(password_hasher.verify(row[1], "Nueva contraseña"))
        self.assertEqual(row[2], "organizador")

    def test_create_user_rejects_invalid_email_before_password_prompt(self):
        args = ["create_user", "--correo", "sin-arroba", "--nombre", "Prueba", "--rol", "participante"]
        with patch("sys.argv", args), patch("app.create_user.getpass") as prompt, patch("sys.stderr"):
            with self.assertRaises(SystemExit) as error:
                create_user()
        self.assertEqual(error.exception.code, 2)
        prompt.assert_not_called()

    def test_login_rejects_null_byte_in_email(self):
        response = self.client.post("/api/v1/auth/login", json={
            "correo": self.email + "\x00", "contrasena": "Una contraseña de prueba",
        })
        self.assert_error(response, 422, "VALIDACION")

    def test_logout_does_not_revoke_another_session(self):
        first = self.login()
        second = self.login()
        self.assertNotEqual(first["token"], second["token"])
        response = self.client.delete("/api/v1/auth/session", headers={
            "Authorization": f"Bearer {first['token']}",
        })
        self.assertEqual(response.status_code, 204)
        response = self.client.get("/api/v1/auth/session", headers={
            "Authorization": f"Bearer {second['token']}",
        })
        self.assertEqual(response.status_code, 200)

    def test_membership_removal_blocks_an_existing_session(self):
        headers = {"Authorization": f"Bearer {self.login()['token']}"}
        with connect() as db:
            db.execute("UPDATE usuarios SET rol = 'organizador' WHERE id = %s", (self.user_id,))
            db.execute("DELETE FROM torneo_miembros WHERE usuario_id = %s", (self.user_id,))
        response = self.permissions_client.put(f"/prueba/torneos/{self.tournament}", headers=headers)
        self.assert_error(response, 404, "TORNEO_NO_ENCONTRADO")

    def test_unexpected_error_is_sanitized(self):
        with TestClient(app, raise_server_exceptions=True) as client:
            with self.assertLogs("app.errors", level="ERROR") as logs:
                with patch("app.auth.connect", side_effect=RuntimeError("detalle-interno-secreto")):
                    response = client.post("/api/v1/auth/login", json={
                        "correo": self.email, "contrasena": "Una contraseña de prueba",
                    })
        self.assert_error(response, 500, "ERROR_INTERNO")
        self.assertNotIn("detalle-interno-secreto", response.text)
        self.assertNotIn("detalle-interno-secreto", "\n".join(logs.output))
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_login_upgrades_an_old_password_hash(self):
        old_hash = PasswordHasher(time_cost=1, memory_cost=8192, parallelism=1).hash(
            "Una contraseña de prueba"
        )
        with connect() as db:
            db.execute(
                "UPDATE usuarios SET contrasena_hash = %s WHERE id = %s",
                (old_hash, self.user_id),
            )
        self.login()
        with connect() as db:
            updated = db.execute(
                "SELECT contrasena_hash FROM usuarios WHERE id = %s", (self.user_id,)
            ).fetchone()[0]
        self.assertNotEqual(updated, old_hash)
        self.assertFalse(password_hasher.check_needs_rehash(updated))
        self.assertTrue(password_hasher.verify(updated, "Una contraseña de prueba"))
