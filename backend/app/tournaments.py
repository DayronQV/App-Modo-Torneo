from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from .auth import AuthenticatedSession, require_session, require_tournament_organizer
from .errors import ErrorResponse
from .results import save_result
from . import tournament_data as data
from .tournament_models import (
    CalendarResponse, Match, MatchResponse, Standing, StandingsResponse,
    ResultRequest, ResultResponse, Team, TournamentResponse, TournamentSnapshot,
)

router = APIRouter(prefix="/api/v1/torneos", tags=["Torneos"], responses={
    401: {"model": ErrorResponse}, 422: {"model": ErrorResponse},
    500: {"model": ErrorResponse}, 503: {"model": ErrorResponse},
})
Session = Annotated[AuthenticatedSession, Depends(require_session)]


def calculate_standings(teams: list[Team], matches: list[Match]) -> list[Standing]:
    rows = {
        team.id: Standing(posicion=1, equipo_id=team.id, pj=0, pg=0, pe=0, pp=0,
                          gf=0, gc=0, dg=0, puntos=0)
        for team in teams
    }
    codes = {team.id: team.codigo for team in teams}
    for match in matches:
        if match.estado != "finalizado":
            continue
        assert match.goles_local is not None and match.goles_visitante is not None
        scores = (
            (match.equipo_local_id, match.goles_local, match.goles_visitante),
            (match.equipo_visitante_id, match.goles_visitante, match.goles_local),
        )
        for team_id, goals_for, goals_against in scores:
            row = rows[team_id]
            row.pj += 1
            row.pg += int(goals_for > goals_against)
            row.pe += int(goals_for == goals_against)
            row.pp += int(goals_for < goals_against)
            row.gf += goals_for
            row.gc += goals_against
            row.dg = row.gf - row.gc
            row.puntos = 3 * row.pg + row.pe
    ordered = sorted(rows.values(), key=lambda row: (-row.puntos, -row.dg, -row.gf, codes[row.equipo_id]))
    for position, row in enumerate(ordered, start=1):
        row.posicion = position
    return ordered


@router.get("", response_model=TournamentResponse)
def list_tournaments(session: Session) -> TournamentResponse:
    return TournamentResponse(torneos=data.list_tournaments(session.usuario.id))


@router.get("/{torneo_id}/calendario", response_model=CalendarResponse,
            responses={404: {"model": ErrorResponse}})
def calendar(torneo_id: UUID, session: Session) -> CalendarResponse:
    with data.read_tournament(session.usuario.id, torneo_id) as db:
        return CalendarResponse(jornadas=data.get_calendar(db, torneo_id, data.get_matches(db, torneo_id)))


@router.get("/{torneo_id}/partidos/{partido_id}", response_model=MatchResponse,
            responses={404: {"model": ErrorResponse}})
def match(torneo_id: UUID, partido_id: UUID, session: Session) -> MatchResponse:
    with data.read_tournament(session.usuario.id, torneo_id) as db:
        return MatchResponse(partido=data.get_match(db, torneo_id, partido_id))


@router.get("/{torneo_id}/tabla", response_model=StandingsResponse,
            responses={404: {"model": ErrorResponse}})
def standings(torneo_id: UUID, session: Session) -> StandingsResponse:
    with data.read_tournament(session.usuario.id, torneo_id) as db:
        return StandingsResponse(tabla=calculate_standings(
            data.get_teams(db, torneo_id), data.get_matches(db, torneo_id),
        ))


@router.get("/{torneo_id}/snapshot", response_model=TournamentSnapshot,
            responses={404: {"model": ErrorResponse}})
def snapshot(torneo_id: UUID, session: Session) -> TournamentSnapshot:
    with data.read_tournament(session.usuario.id, torneo_id) as db:
        tournament = data.get_tournament(db, torneo_id)
        teams = data.get_teams(db, torneo_id)
        matches = data.get_matches(db, torneo_id)
        return TournamentSnapshot(
            torneo=tournament, equipos=teams,
            jornadas=data.get_calendar(db, torneo_id, matches),
            tabla=calculate_standings(teams, matches),
            generado_en=datetime.now(timezone.utc),
        )


@router.put("/{torneo_id}/partidos/{partido_id}/resultado", response_model=ResultResponse,
            responses={403: {"model": ErrorResponse}, 404: {"model": ErrorResponse},
                       409: {"model": ErrorResponse}})
def register_result(
    torneo_id: UUID, partido_id: UUID, body: ResultRequest,
    session: Annotated[AuthenticatedSession, Depends(require_tournament_organizer)],
) -> ResultResponse:
    return save_result(session.usuario.id, torneo_id, partido_id, body)
