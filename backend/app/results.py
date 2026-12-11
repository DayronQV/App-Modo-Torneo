from contextlib import closing
from uuid import UUID

from psycopg.rows import dict_row

from .auth import ensure_tournament_organizer
from .database import connect
from .errors import ApiError
from .tournament_data import MATCH_COLUMNS
from .tournament_models import Match, ResultRequest, ResultResponse


def save_result(
    user_id: UUID, tournament_id: UUID, match_id: UUID, body: ResultRequest,
) -> ResultResponse:
    # Garantizar el cierre incluso si commit/rollback fallan al salir de db.
    with closing(connect()) as db, db:
        db.row_factory = dict_row
        # Orden único de bloqueo: torneo y después partido. También serializa
        # resultados de partidos distintos que incrementan la misma revisión.
        tournament = db.execute(
            "SELECT revision FROM torneos WHERE id = %s FOR UPDATE", (tournament_id,),
        ).fetchone()
        if tournament is None:
            raise ApiError(404, "TORNEO_NO_ENCONTRADO", "El torneo no está disponible.")
        # El permiso puede haber cambiado mientras se esperaba el bloqueo del
        # torneo. Mantener rol y pertenencia estables hasta el commit.
        ensure_tournament_organizer(db, tournament_id, user_id)
        current = db.execute(
            f"SELECT {MATCH_COLUMNS} FROM partidos WHERE torneo_id = %s AND id = %s FOR UPDATE",
            (tournament_id, match_id),
        ).fetchone()
        if current is None:
            raise ApiError(404, "PARTIDO_NO_ENCONTRADO", "El partido no está disponible.")
        same_result = (
            current["estado"] == "finalizado"
            and current["goles_local"] == body.goles_local
            and current["goles_visitante"] == body.goles_visitante
        )
        if same_result:
            # Un reintento puede conservar la versión anterior a su primer PUT.
            response = ResultResponse(
                partido=Match.model_validate(current), revision_torneo=tournament["revision"],
            )
        else:
            if current["version"] != body.version_esperada:
                raise ApiError(409, "CONFLICTO_VERSION", "El partido cambió. Actualiza antes de reintentar.")
            updated = db.execute(
                f"""UPDATE partidos SET estado = 'finalizado', goles_local = %s,
                    goles_visitante = %s, actualizado_en = clock_timestamp(), version = version + 1
                    WHERE torneo_id = %s AND id = %s RETURNING {MATCH_COLUMNS}""",
                (body.goles_local, body.goles_visitante, tournament_id, match_id),
            ).fetchone()
            revision = db.execute(
                "UPDATE torneos SET revision = revision + 1 WHERE id = %s RETURNING revision",
                (tournament_id,),
            ).fetchone()["revision"]
            response = ResultResponse(partido=Match.model_validate(updated), revision_torneo=revision)
    # El contexto confirma la transacción antes de permitir una respuesta 200.
    return response
