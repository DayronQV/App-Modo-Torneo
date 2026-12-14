from contextlib import contextmanager
from collections.abc import Iterator
from uuid import UUID

from psycopg import Connection, IsolationLevel
from psycopg.rows import dict_row

from .auth import ensure_tournament_member
from .database import connect
from .errors import ApiError
from .tournament_models import Match, Round, Team, Tournament

MATCH_COLUMNS = """id, torneo_id, equipo_local_id, equipo_visitante_id,
                   jornada, inicio_en, actualizado_en, estado, goles_local,
                   goles_visitante, version"""


@contextmanager
def read_tournament(user_id: UUID, tournament_id: UUID) -> Iterator[Connection]:
    with connect() as db:
        db.isolation_level = IsolationLevel.REPEATABLE_READ
        db.read_only = True
        db.row_factory = dict_row
        ensure_tournament_member(db, tournament_id, user_id)
        yield db


def list_tournaments(user_id: UUID) -> list[Tournament]:
    with connect() as db, db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(
            """SELECT t.id, t.nombre, t.zona_horaria, t.revision
               FROM torneos t JOIN torneo_miembros m ON m.torneo_id = t.id
               WHERE m.usuario_id = %s ORDER BY t.nombre, t.id""", (user_id,),
        )
        return [Tournament.model_validate(row) for row in cursor.fetchall()]


def get_tournament(db: Connection, tournament_id: UUID) -> Tournament:
    row = db.execute(
        "SELECT id, nombre, zona_horaria, revision FROM torneos WHERE id = %s",
        (tournament_id,),
    ).fetchone()
    if row is None:
        raise ApiError(404, "TORNEO_NO_ENCONTRADO", "El torneo no está disponible.")
    return Tournament.model_validate(row)


def get_teams(db: Connection, tournament_id: UUID) -> list[Team]:
    rows = db.execute(
        'SELECT id, nombre, codigo, escudo_url FROM equipos WHERE torneo_id = %s ORDER BY codigo COLLATE "C"',
        (tournament_id,),
    ).fetchall()
    return [Team.model_validate(row) for row in rows]


def get_matches(db: Connection, tournament_id: UUID) -> list[Match]:
    rows = db.execute(
        f"SELECT {MATCH_COLUMNS} FROM partidos WHERE torneo_id = %s ORDER BY jornada, inicio_en, id",
        (tournament_id,),
    ).fetchall()
    return [Match.model_validate(row) for row in rows]


def get_match(db: Connection, tournament_id: UUID, match_id: UUID) -> Match:
    row = db.execute(
        f"SELECT {MATCH_COLUMNS} FROM partidos WHERE torneo_id = %s AND id = %s",
        (tournament_id, match_id),
    ).fetchone()
    if row is None:
        raise ApiError(404, "PARTIDO_NO_ENCONTRADO", "El partido no está disponible.")
    return Match.model_validate(row)


def get_calendar(db: Connection, tournament_id: UUID, matches: list[Match]) -> list[Round]:
    rounds = db.execute(
        "SELECT numero FROM jornadas WHERE torneo_id = %s ORDER BY numero", (tournament_id,),
    ).fetchall()
    grouped = {row["numero"]: [] for row in rounds}
    for match in matches:
        grouped[match.jornada].append(match)
    return [Round(numero=number, partidos=games) for number, games in grouped.items()]
