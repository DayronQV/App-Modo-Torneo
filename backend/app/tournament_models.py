from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, Field, model_validator

Positive = Annotated[int, Field(ge=1)]
Nonnegative = Annotated[int, Field(ge=0)]
Goals = Annotated[int, Field(ge=0, le=99)]
UtcDateTime = Annotated[datetime, AfterValidator(lambda value: value.astimezone(timezone.utc))]


class Tournament(BaseModel):
    id: UUID
    nombre: str
    zona_horaria: Literal["America/Guayaquil"]
    revision: Positive


class Team(BaseModel):
    id: UUID
    nombre: str
    codigo: Annotated[str, Field(pattern=r"^[A-Z0-9]+$")]
    escudo_url: str | None = None


class Match(BaseModel):
    id: UUID
    torneo_id: UUID
    equipo_local_id: UUID
    equipo_visitante_id: UUID
    jornada: Positive
    inicio_en: UtcDateTime
    actualizado_en: UtcDateTime
    estado: Literal["programado", "finalizado"]
    goles_local: Goals | None
    goles_visitante: Goals | None
    version: Positive

    @model_validator(mode="after")
    def validate_result(self):
        if self.equipo_local_id == self.equipo_visitante_id:
            raise ValueError("El partido requiere dos equipos distintos.")
        if self.estado == "programado":
            if self.goles_local is not None or self.goles_visitante is not None:
                raise ValueError("Un partido programado debe tener goles nulos.")
        elif self.goles_local is None or self.goles_visitante is None:
            raise ValueError("Un partido finalizado requiere ambos marcadores.")
        return self


class Round(BaseModel):
    numero: Positive
    partidos: list[Match]


class Standing(BaseModel):
    posicion: Positive
    equipo_id: UUID
    pj: Nonnegative
    pg: Nonnegative
    pe: Nonnegative
    pp: Nonnegative
    gf: Nonnegative
    gc: Nonnegative
    dg: int
    puntos: Nonnegative


class TournamentResponse(BaseModel):
    torneos: list[Tournament]


class CalendarResponse(BaseModel):
    jornadas: list[Round]


class MatchResponse(BaseModel):
    partido: Match


class StandingsResponse(BaseModel):
    tabla: list[Standing]


class TournamentSnapshot(BaseModel):
    torneo: Tournament
    equipos: list[Team]
    jornadas: list[Round]
    tabla: list[Standing]
    generado_en: UtcDateTime


class ResultRequest(BaseModel):
    goles_local: Annotated[int, Field(strict=True, ge=0, le=99)]
    goles_visitante: Annotated[int, Field(strict=True, ge=0, le=99)]
    version_esperada: Annotated[int, Field(strict=True, ge=1)]


class ResultResponse(BaseModel):
    partido: Match
    revision_torneo: Positive
