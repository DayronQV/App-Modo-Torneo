"""Cargar el torneo de demostración y las cuentas organizador/participante sin guardar contraseñas."""

import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
from getpass import getpass
import os
from uuid import UUID

from pydantic import EmailStr, TypeAdapter, ValidationError

from .auth import password_hasher
from .database import connect

DEMO_TOURNAMENT_ID = UUID("10000000-0000-4000-8000-000000000001")
DEMO_TOURNAMENT_NAME = "Copa Universitaria UPSE 2026"
DEMO_SCHEDULED_MATCH_ID = UUID("10000000-0000-4000-8000-000000000204")

DEMO_TEAMS: tuple[tuple[UUID, str, str], ...] = (
    (UUID("10000000-0000-4000-8000-000000000101"), "Sistemas FC", "SIS"),
    (UUID("10000000-0000-4000-8000-000000000102"), "Telecom United", "TEL"),
    (UUID("10000000-0000-4000-8000-000000000103"), "Electrónica SC", "ELE"),
    (UUID("10000000-0000-4000-8000-000000000104"), "Industrial Atlético", "IND"),
)

DEMO_ROUNDS: tuple[int, ...] = (1, 2, 3)


@dataclass(frozen=True)
class DemoMatch:
    id: UUID
    jornada: int
    local_id: UUID
    visitante_id: UUID
    inicio_en: datetime
    estado: str
    goles_local: int | None
    goles_visitante: int | None


SIS, TEL, ELE, IND = (team[0] for team in DEMO_TEAMS)

DEMO_MATCHES: tuple[DemoMatch, ...] = (
    DemoMatch(
        id=UUID("10000000-0000-4000-8000-000000000201"),
        jornada=1,
        local_id=SIS,
        visitante_id=TEL,
        inicio_en=datetime(2026, 12, 5, 20, 0, tzinfo=timezone.utc),
        estado="finalizado",
        goles_local=2,
        goles_visitante=1,
    ),
    DemoMatch(
        id=UUID("10000000-0000-4000-8000-000000000202"),
        jornada=1,
        local_id=ELE,
        visitante_id=IND,
        inicio_en=datetime(2026, 12, 5, 22, 0, tzinfo=timezone.utc),
        estado="finalizado",
        goles_local=1,
        goles_visitante=1,
    ),
    DemoMatch(
        id=UUID("10000000-0000-4000-8000-000000000203"),
        jornada=2,
        local_id=SIS,
        visitante_id=ELE,
        inicio_en=datetime(2026, 12, 12, 20, 0, tzinfo=timezone.utc),
        estado="finalizado",
        goles_local=3,
        goles_visitante=0,
    ),
    # Partido programado listo para registrar marcador en vivo (goles nulos, version = 1).
    DemoMatch(
        id=DEMO_SCHEDULED_MATCH_ID,
        jornada=2,
        local_id=TEL,
        visitante_id=IND,
        inicio_en=datetime(2026, 12, 15, 21, 0, tzinfo=timezone.utc),
        estado="programado",
        goles_local=None,
        goles_visitante=None,
    ),
    DemoMatch(
        id=UUID("10000000-0000-4000-8000-000000000205"),
        jornada=3,
        local_id=IND,
        visitante_id=SIS,
        inicio_en=datetime(2026, 12, 19, 20, 0, tzinfo=timezone.utc),
        estado="programado",
        goles_local=None,
        goles_visitante=None,
    ),
    DemoMatch(
        id=UUID("10000000-0000-4000-8000-000000000206"),
        jornada=3,
        local_id=TEL,
        visitante_id=ELE,
        inicio_en=datetime(2026, 12, 19, 22, 0, tzinfo=timezone.utc),
        estado="programado",
        goles_local=None,
        goles_visitante=None,
    ),
)


def _normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    if not email:
        raise ValueError("El correo es obligatorio.")
    return str(TypeAdapter(EmailStr).validate_python(email))


def _ensure_user(
    db, *, email: str, name: str, role: str, password: str, update_password: bool = False
) -> UUID:
    normalized = _normalize_email(email)
    existing = db.execute(
        "SELECT id, rol FROM usuarios WHERE correo = %s",
        (normalized,),
    ).fetchone()
    if existing is not None:
        user_id, current_role = existing
        if current_role != role:
            raise ValueError(
                f"La cuenta {normalized} ya existe con rol '{current_role}', se esperaba '{role}'."
            )
        if update_password:
            db.execute(
                "UPDATE usuarios SET contrasena_hash = %s WHERE id = %s",
                (password_hasher.hash(password), user_id),
            )
        return user_id

    if not password:
        raise ValueError(f"Se requiere contraseña para crear la cuenta {normalized}.")
    return db.execute(
        """INSERT INTO usuarios (correo, nombre, contrasena_hash, rol)
           VALUES (%s, %s, %s, %s)
           RETURNING id""",
        (normalized, name.strip(), password_hasher.hash(password), role),
    ).fetchone()[0]


def seed_demo_tournament(
    *,
    organizer_email: str,
    organizer_name: str,
    organizer_password: str,
    participant_email: str,
    participant_name: str,
    participant_password: str,
    update_passwords: bool = False,
) -> dict[str, UUID]:
    """Inserta de forma idempotente el torneo de demostración y ambas cuentas miembro."""
    with connect() as db:
        organizer_id = _ensure_user(
            db,
            email=organizer_email,
            name=organizer_name,
            role="organizador",
            password=organizer_password,
            update_password=update_passwords,
        )
        participant_id = _ensure_user(
            db,
            email=participant_email,
            name=participant_name,
            role="participante",
            password=participant_password,
            update_password=update_passwords,
        )

        db.execute(
            """INSERT INTO torneos (id, nombre, zona_horaria, revision)
               VALUES (%s, %s, 'America/Guayaquil', 1)
               ON CONFLICT (id) DO NOTHING""",
            (DEMO_TOURNAMENT_ID, DEMO_TOURNAMENT_NAME),
        )
        for user_id in (organizer_id, participant_id):
            db.execute(
                """INSERT INTO torneo_miembros (torneo_id, usuario_id)
                   VALUES (%s, %s)
                   ON CONFLICT (torneo_id, usuario_id) DO NOTHING""",
                (DEMO_TOURNAMENT_ID, user_id),
            )
        for team_id, team_name, team_code in DEMO_TEAMS:
            db.execute(
                """INSERT INTO equipos (id, torneo_id, nombre, codigo)
                   VALUES (%s, %s, %s, %s)
                   ON CONFLICT (id) DO NOTHING""",
                (team_id, DEMO_TOURNAMENT_ID, team_name, team_code),
            )
        for round_number in DEMO_ROUNDS:
            db.execute(
                """INSERT INTO jornadas (torneo_id, numero)
                   VALUES (%s, %s)
                   ON CONFLICT (torneo_id, numero) DO NOTHING""",
                (DEMO_TOURNAMENT_ID, round_number),
            )
        for match in DEMO_MATCHES:
            db.execute(
                """INSERT INTO partidos (
                       id, torneo_id, jornada, equipo_local_id, equipo_visitante_id,
                       inicio_en, estado, goles_local, goles_visitante, version
                   )
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 1)
                   ON CONFLICT (id) DO NOTHING""",
                (
                    match.id,
                    DEMO_TOURNAMENT_ID,
                    match.jornada,
                    match.local_id,
                    match.visitante_id,
                    match.inicio_en,
                    match.estado,
                    match.goles_local,
                    match.goles_visitante,
                ),
            )

    return {
        "torneo_id": DEMO_TOURNAMENT_ID,
        "organizador_id": organizer_id,
        "participante_id": participant_id,
        "partido_programado_id": DEMO_SCHEDULED_MATCH_ID,
    }


def _read_password(label: str, env_var: str) -> str:
    from_env = os.environ.get(env_var)
    if from_env:
        return from_env
    password = getpass(f"Contraseña para {label}: ")
    confirm = getpass(f"Repite la contraseña para {label}: ")
    if not password or password != confirm:
        raise ValueError("Las contraseñas deben coincidir y no estar vacías.")
    return password


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Cargar el torneo de demostración y las cuentas organizador/participante",
    )
    parser.add_argument("--organizador-correo", default="organizador@modotorneo.ec")
    parser.add_argument("--organizador-nombre", default="Organizador Demo")
    parser.add_argument("--participante-correo", default="participante@modotorneo.ec")
    parser.add_argument("--participante-nombre", default="Participante Demo")
    parser.add_argument(
        "--actualizar-contrasenas",
        action="store_true",
        help="Actualiza la contraseña si las cuentas ya existían.",
    )
    args = parser.parse_args()

    try:
        organizer_email = _normalize_email(args.organizador_correo)
        participant_email = _normalize_email(args.participante_correo)
        if organizer_email == participant_email:
            raise ValueError("Las cuentas organizador y participante deben usar correos distintos.")
        organizer_password = _read_password(
            f"organizador ({organizer_email})", "DEMO_ORGANIZER_PASSWORD"
        )
        participant_password = _read_password(
            f"participante ({participant_email})", "DEMO_PARTICIPANT_PASSWORD"
        )
        summary = seed_demo_tournament(
            organizer_email=organizer_email,
            organizer_name=args.organizador_nombre,
            organizer_password=organizer_password,
            participant_email=participant_email,
            participant_name=args.participante_nombre,
            participant_password=participant_password,
            update_passwords=args.actualizar_contrasenas,
        )
    except (ValueError, ValidationError) as error:
        parser.error(str(error))

    print(f"Torneo listo: {DEMO_TOURNAMENT_NAME} ({summary['torneo_id']})")
    print(f"Partido programado para pruebas: {summary['partido_programado_id']}")
    print(f"Organizador: {organizer_email}")
    print(f"Participante: {participant_email}")


if __name__ == "__main__":
    main()
