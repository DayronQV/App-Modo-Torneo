"""Import teams and fixtures of a real competition from football-data.org into PostgreSQL.

Run: docker compose exec api python -m app.import_football_data --competicion PL --temporada 2025
"""

from __future__ import annotations

import argparse
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from urllib.parse import urlsplit
from uuid import NAMESPACE_URL, UUID, uuid5

from .database import connect
from .football_data import FootballDataClient, FootballDataError
from .seed_demo import _normalize_email

# Fixed namespace: the same competition, season, team or match always yields the same UUID.
IMPORT_NAMESPACE = uuid5(NAMESPACE_URL, "https://github.com/DayronQV/App-Modo-Torneo/football-data")
DEMO_ORGANIZER_EMAIL = "organizador@modotorneo.ec"
DEMO_PARTICIPANT_EMAIL = "participante@modotorneo.ec"
# Crests are stored as URLs only and must come from the provider's own CDN over HTTPS.
CREST_HOST = "crests.football-data.org"


def tournament_id(competition: str, season: int) -> UUID:
    return uuid5(IMPORT_NAMESPACE, f"torneo:{competition}:{season}")


def team_id(competition: str, season: int, external_id: int) -> UUID:
    return uuid5(IMPORT_NAMESPACE, f"equipo:{competition}:{season}:{external_id}")


def match_id(competition: str, season: int, external_id: int) -> UUID:
    return uuid5(IMPORT_NAMESPACE, f"partido:{competition}:{season}:{external_id}")


@dataclass(frozen=True)
class ImportedTeam:
    id: UUID
    name: str
    code: str
    crest_url: str | None = None


@dataclass(frozen=True)
class ImportedMatch:
    id: UUID
    jornada: int
    local_id: UUID
    visitante_id: UUID
    inicio_en: datetime


@dataclass
class ImportPlan:
    tournament_id: UUID
    tournament_name: str
    teams: list[ImportedTeam] = field(default_factory=list)
    rounds: list[int] = field(default_factory=list)
    matches: list[ImportedMatch] = field(default_factory=list)
    skipped: dict[str, int] = field(default_factory=dict)


@dataclass
class ImportResult:
    plan: ImportPlan
    teams_changed: int = 0
    matches_added: int = 0
    matches_rescheduled: int = 0
    revision: int | None = None


def _text(value) -> str:
    return value.strip() if isinstance(value, str) else ""


def _crest_url(value) -> str | None:
    """Accept only https URLs on the provider's crest host; anything else is dropped."""
    raw = _text(value)
    if not raw or len(raw) > 300 or any(char.isspace() or ord(char) < 32 for char in raw):
        return None
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError:
        return None
    if parts.scheme != "https" or parts.hostname != CREST_HOST:
        return None
    if parts.username or parts.password or port not in (None, 443) or not parts.path.strip("/"):
        return None
    return raw


def _clean_code(raw: str) -> str:
    text = unicodedata.normalize("NFKD", raw).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]", "", text).upper()


def _base_code(team: dict) -> str:
    code = _clean_code(_text(team.get("tla")))
    if not code:
        code = _clean_code(_text(team.get("shortName")) or _text(team.get("name")))[:3]
    return code or f"T{team['id']}"


def _assign_codes(teams: dict[int, dict]) -> dict[int, str]:
    """Unique code per team inside the tournament, stable for the same set of teams."""
    codes: dict[int, str] = {}
    taken: set[str] = set()
    for external_id in sorted(teams):
        base = _base_code(teams[external_id])
        code, counter = base, 2
        while code in taken:
            code = f"{base}{counter}"
            counter += 1
        taken.add(code)
        codes[external_id] = code
    return codes


def _tournament_name(payload: dict, competition: str, season: int) -> str:
    name = _text((payload.get("competition") or {}).get("name")) or competition
    # The response root has no season object; each match carries it.
    first_match = next((m for m in payload.get("matches", []) if isinstance(m, dict)), {})
    season_info = payload.get("season") or first_match.get("season") or {}
    if not isinstance(season_info, dict):
        season_info = {}
    try:
        first = int(str(season_info["startDate"])[:4])
        last = int(str(season_info["endDate"])[:4])
    except (KeyError, ValueError):
        first = last = season
    return f"{name} {first}/{last}" if last > first else f"{name} {first}"


def _parse_kickoff(raw) -> datetime | None:
    if not isinstance(raw, str):
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else None


def _is_team(team) -> bool:
    return isinstance(team, dict) and isinstance(team.get("id"), int) and bool(
        _text(team.get("shortName")) or _text(team.get("name"))
    )


def build_plan(payload: dict, competition: str, season: int) -> ImportPlan:
    """Map a football-data `matches` response to our tables, without touching the database."""
    raw_matches = payload.get("matches")
    if not isinstance(raw_matches, list):
        raise FootballDataError("La respuesta de football-data.org no incluye la lista de partidos.")

    skipped: dict[str, int] = {}

    def skip(reason: str) -> None:
        skipped[reason] = skipped.get(reason, 0) + 1

    teams: dict[int, dict] = {}
    usable: list[tuple[int, int, int, int, datetime]] = []
    for item in raw_matches:
        if not isinstance(item, dict) or not isinstance(item.get("id"), int):
            skip("partido sin identificador")
            continue
        home, away = item.get("homeTeam"), item.get("awayTeam")
        if not _is_team(home) or not _is_team(away):
            skip("equipos aún sin definir")
            continue
        if home["id"] == away["id"]:
            skip("equipos repetidos")
            continue
        matchday = item.get("matchday")
        if not isinstance(matchday, int) or isinstance(matchday, bool) or matchday < 1:
            skip("sin jornada")
            continue
        kickoff = _parse_kickoff(item.get("utcDate"))
        if kickoff is None:
            skip("sin fecha")
            continue
        teams[home["id"]] = home
        teams[away["id"]] = away
        usable.append((item["id"], matchday, home["id"], away["id"], kickoff))

    codes = _assign_codes(teams)
    plan = ImportPlan(
        tournament_id=tournament_id(competition, season),
        tournament_name=_tournament_name(payload, competition, season),
        skipped=skipped,
    )
    for external_id in sorted(teams):
        team = teams[external_id]
        plan.teams.append(
            ImportedTeam(
                id=team_id(competition, season, external_id),
                name=_text(team.get("shortName")) or _text(team.get("name")),
                code=codes[external_id],
                crest_url=_crest_url(team.get("crest")),
            )
        )
    seen: set[UUID] = set()
    for external_id, matchday, home_id, away_id, kickoff in sorted(usable, key=lambda row: row[0]):
        uid = match_id(competition, season, external_id)
        if uid in seen:
            skip("partido repetido")
            continue
        seen.add(uid)
        plan.matches.append(
            ImportedMatch(
                id=uid,
                jornada=matchday,
                local_id=team_id(competition, season, home_id),
                visitante_id=team_id(competition, season, away_id),
                inicio_en=kickoff,
            )
        )
    plan.rounds = sorted({match.jornada for match in plan.matches})
    if not plan.matches:
        raise FootballDataError(
            "La competición no tiene partidos importables para esa temporada."
        )
    return plan


def _find_members(db, emails: list[str]) -> list[UUID]:
    ids: list[UUID] = []
    missing: list[str] = []
    for email in emails:
        row = db.execute("SELECT id FROM usuarios WHERE correo = %s", (email,)).fetchone()
        if row is None:
            missing.append(email)
        else:
            ids.append(row[0])
    if missing:
        raise ValueError(
            "No existe la cuenta: "
            + ", ".join(missing)
            + ". Créala antes con `python -m app.create_user` o `python -m app.seed_demo`."
        )
    return ids


def save_plan(plan: ImportPlan, member_emails: list[str]) -> ImportResult:
    """Idempotent load. Never rewrites a confirmed score or touches the demo tournament."""
    result = ImportResult(plan=plan)
    with connect() as db:
        member_ids = _find_members(db, member_emails)
        created = db.execute(
            """INSERT INTO torneos (id, nombre, zona_horaria, revision)
               VALUES (%s, %s, 'America/Guayaquil', 1)
               ON CONFLICT (id) DO NOTHING""",
            (plan.tournament_id, plan.tournament_name),
        ).rowcount
        # Same lock order as results.py (tournament first) so a score being saved waits for us.
        db.execute("SELECT 1 FROM torneos WHERE id = %s FOR UPDATE", (plan.tournament_id,))
        for user_id in member_ids:
            db.execute(
                """INSERT INTO torneo_miembros (torneo_id, usuario_id) VALUES (%s, %s)
                   ON CONFLICT (torneo_id, usuario_id) DO NOTHING""",
                (plan.tournament_id, user_id),
            )
        for team in plan.teams:
            result.teams_changed += db.execute(
                """INSERT INTO equipos (id, torneo_id, nombre, codigo, escudo_url)
                   VALUES (%s, %s, %s, %s, %s)
                   ON CONFLICT (id) DO UPDATE
                   SET nombre = EXCLUDED.nombre,
                       escudo_url = COALESCE(EXCLUDED.escudo_url, equipos.escudo_url)
                   WHERE equipos.torneo_id = EXCLUDED.torneo_id
                     AND (equipos.nombre IS DISTINCT FROM EXCLUDED.nombre
                          OR (EXCLUDED.escudo_url IS NOT NULL
                              AND equipos.escudo_url IS DISTINCT FROM EXCLUDED.escudo_url))""",
                (team.id, plan.tournament_id, team.name, team.code, team.crest_url),
            ).rowcount
        for number in plan.rounds:
            db.execute(
                """INSERT INTO jornadas (torneo_id, numero) VALUES (%s, %s)
                   ON CONFLICT (torneo_id, numero) DO NOTHING""",
                (plan.tournament_id, number),
            )
        for match in plan.matches:
            inserted = db.execute(
                """INSERT INTO partidos (
                       id, torneo_id, jornada, equipo_local_id, equipo_visitante_id,
                       inicio_en, estado, goles_local, goles_visitante, version
                   )
                   VALUES (%s, %s, %s, %s, %s, %s, 'programado', NULL, NULL, 1)
                   ON CONFLICT (id) DO NOTHING""",
                (
                    match.id,
                    plan.tournament_id,
                    match.jornada,
                    match.local_id,
                    match.visitante_id,
                    match.inicio_en,
                ),
            ).rowcount
            if inserted:
                result.matches_added += 1
                continue
            # Only a kickoff change on a match nobody has scored yet. Anything confirmed stays.
            result.matches_rescheduled += db.execute(
                """UPDATE partidos SET inicio_en = %s, actualizado_en = clock_timestamp()
                   WHERE id = %s AND torneo_id = %s AND estado = 'programado' AND version = 1
                     AND goles_local IS NULL AND goles_visitante IS NULL
                     AND inicio_en IS DISTINCT FROM %s""",
                (match.inicio_en, match.id, plan.tournament_id, match.inicio_en),
            ).rowcount
        changed = result.teams_changed or result.matches_added or result.matches_rescheduled
        if changed and not created:
            # Clients compare the revision to know the snapshot changed.
            db.execute("UPDATE torneos SET revision = revision + 1 WHERE id = %s", (plan.tournament_id,))
        result.revision = db.execute(
            "SELECT revision FROM torneos WHERE id = %s", (plan.tournament_id,)
        ).fetchone()[0]
    return result


def import_competition(
    client: FootballDataClient, competition: str, season: int, member_emails: list[str]
) -> ImportResult:
    plan = build_plan(client.get_matches(competition, season), competition, season)
    return save_plan(plan, member_emails)


def _print_plan(plan: ImportPlan) -> None:
    print(f"Torneo: {plan.tournament_name} ({plan.tournament_id})")
    with_crest = sum(1 for team in plan.teams if team.crest_url)
    print(f"Escudos válidos: {with_crest} de {len(plan.teams)}")
    print(f"Equipos: {len(plan.teams)} · Jornadas: {len(plan.rounds)} · Partidos: {len(plan.matches)}")
    for reason, count in sorted(plan.skipped.items()):
        print(f"Omitidos ({reason}): {count}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Importar equipos y calendario de una competición real desde football-data.org",
    )
    parser.add_argument("--competicion", required=True, help="Código de la competición, por ejemplo PL, PD o CL.")
    parser.add_argument("--temporada", required=True, type=int, help="Año de inicio de la temporada, por ejemplo 2025.")
    parser.add_argument(
        "--miembro",
        action="append",
        default=[],
        metavar="CORREO",
        help="Cuenta existente que verá el torneo. Se puede repetir.",
    )
    parser.add_argument(
        "--incluir-demo",
        action="store_true",
        help="Añade las cuentas de demostración (organizador y participante).",
    )
    parser.add_argument(
        "--sin-guardar",
        action="store_true",
        help="Solo descarga y muestra el resumen; no escribe en la base de datos.",
    )
    args = parser.parse_args()

    try:
        competition = args.competicion.strip().upper()
        emails = [_normalize_email(email) for email in args.miembro]
        if args.incluir_demo:
            emails += [DEMO_ORGANIZER_EMAIL, DEMO_PARTICIPANT_EMAIL]
        emails = list(dict.fromkeys(emails))
        client = FootballDataClient.from_environment(log=print)
        plan = build_plan(client.get_matches(competition, args.temporada), competition, args.temporada)
        _print_plan(plan)
        if args.sin_guardar:
            print("Sin guardar: no se escribió nada en la base de datos.")
            return
        result = save_plan(plan, emails)
    except (FootballDataError, ValueError) as error:
        parser.error(str(error))

    print(
        f"Importación lista: {result.matches_added} partidos nuevos, "
        f"{result.matches_rescheduled} con horario actualizado, {result.teams_changed} equipos nuevos o actualizados, revisión {result.revision}."
    )
    if not emails:
        print("Ninguna cuenta es miembro del torneo: usa --miembro o --incluir-demo para verlo en la app.")


if __name__ == "__main__":
    main()
