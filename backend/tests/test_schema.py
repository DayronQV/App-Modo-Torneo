"""Pruebas de integridad con PostgreSQL migrado. Cada prueba revierte sus datos."""

import unittest
from uuid import uuid4

import psycopg

from app.database import connect


class SchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = connect()
        self.addCleanup(self.db.close)
        self.addCleanup(self.db.rollback)
        self.user = self.db.execute(
            """INSERT INTO usuarios (correo, nombre, contrasena_hash, rol)
               VALUES (%s, 'Prueba', 'hash-de-prueba', 'organizador') RETURNING id""",
            (f"{uuid4()}@example.com",),
        ).fetchone()[0]
        self.tournament = self.db.execute(
            "INSERT INTO torneos (nombre) VALUES ('Prueba') RETURNING id"
        ).fetchone()[0]
        self.db.execute("INSERT INTO jornadas VALUES (%s, 1)", (self.tournament,))
        self.teams = [
            self.db.execute(
                "INSERT INTO equipos (torneo_id, nombre, codigo) VALUES (%s, %s, %s) RETURNING id",
                (self.tournament, code, code),
            ).fetchone()[0]
            for code in ("HAL", "LOB")
        ]
        self.match = self.db.execute(
            """INSERT INTO partidos
               (torneo_id, jornada, equipo_local_id, equipo_visitante_id, inicio_en)
               VALUES (%s, 1, %s, %s, now()) RETURNING id""",
            (self.tournament, *self.teams),
        ).fetchone()[0]

    def test_defaults_and_result(self):
        self.assertEqual(self.db.execute(
            "SELECT estado, goles_local, goles_visitante, version FROM partidos WHERE id = %s",
            (self.match,),
        ).fetchone(), ("programado", None, None, 1))
        self.db.execute(
            """UPDATE partidos SET estado = 'finalizado', goles_local = 2,
               goles_visitante = 1, version = version + 1 WHERE id = %s""",
            (self.match,),
        )
        self.assertEqual(self.db.execute(
            "SELECT estado, goles_local, goles_visitante, version FROM partidos WHERE id = %s",
            (self.match,),
        ).fetchone(), ("finalizado", 2, 1, 2))
        self.assertEqual(self.db.execute(
            "SELECT revision FROM torneos WHERE id = %s", (self.tournament,)
        ).fetchone()[0], 1)

    def test_invalid_values(self):
        cases = [
            ("UPDATE partidos SET goles_local = 0 WHERE id = %s", self.match),
            ("UPDATE partidos SET estado = 'finalizado' WHERE id = %s", self.match),
            ("UPDATE partidos SET estado = 'cancelado' WHERE id = %s", self.match),
            ("UPDATE partidos SET estado = 'finalizado', goles_local = 100, goles_visitante = 1 WHERE id = %s", self.match),
            ("UPDATE partidos SET estado = 'finalizado', goles_local = -1, goles_visitante = 1 WHERE id = %s", self.match),
            ("UPDATE partidos SET version = 0 WHERE id = %s", self.match),
            ("UPDATE partidos SET equipo_local_id = equipo_visitante_id WHERE id = %s", self.match),
            ("UPDATE partidos SET jornada = 2 WHERE id = %s", self.match),
            ("UPDATE usuarios SET rol = 'admin' WHERE id = %s", self.user),
            ("UPDATE usuarios SET correo = ' USER@example.com ' WHERE id = %s", self.user),
            ("UPDATE torneos SET revision = 0 WHERE id = %s", self.tournament),
            ("INSERT INTO jornadas VALUES (%s, 1)", self.tournament),
            ("INSERT INTO equipos (torneo_id, nombre, codigo) VALUES (%s, 'Duplicado', 'HAL')", self.tournament),
            ("DELETE FROM equipos WHERE id = %s", self.teams[0]),
        ]
        for query, value in cases:
            with self.subTest(query=query):
                with self.assertRaises(psycopg.IntegrityError):
                    with self.db.transaction():
                        self.db.execute(query, (value,))

    def test_cross_tournament_team(self):
        other = self.db.execute(
            "INSERT INTO torneos (nombre) VALUES ('Otro') RETURNING id"
        ).fetchone()[0]
        team = self.db.execute(
            "INSERT INTO equipos (torneo_id, nombre, codigo) VALUES (%s, 'Otro', 'OTR') RETURNING id",
            (other,),
        ).fetchone()[0]
        with self.assertRaises(psycopg.errors.ForeignKeyViolation):
            with self.db.transaction():
                self.db.execute(
                    "UPDATE partidos SET equipo_visitante_id = %s WHERE id = %s", (team, self.match)
                )

    def test_unique_membership_and_token(self):
        self.db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)", (self.tournament, self.user))
        with self.assertRaises(psycopg.errors.UniqueViolation):
            with self.db.transaction():
                self.db.execute("INSERT INTO torneo_miembros VALUES (%s, %s)", (self.tournament, self.user))
        query = """INSERT INTO sesiones (usuario_id, token_hash, expira_en)
                   VALUES (%s, %s, now() + interval '7 days')"""
        self.db.execute(query, (self.user, "a" * 64))
        with self.assertRaises(psycopg.errors.UniqueViolation):
            with self.db.transaction():
                self.db.execute(query, (self.user, "a" * 64))
        with self.assertRaises(psycopg.errors.CheckViolation):
            with self.db.transaction():
                self.db.execute(query, (self.user, "token-en-claro"))
