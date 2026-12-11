from datetime import datetime, timedelta, timezone
from hashlib import sha256
import secrets
from typing import Annotated, Literal
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg.rows import dict_row
from psycopg import Connection
from pydantic import BaseModel, EmailStr, Field, SecretStr, field_validator

from .database import connect
from .errors import ApiError, ErrorResponse

password_hasher = PasswordHasher()
dummy_hash = password_hasher.hash(secrets.token_urlsafe(32))
bearer = HTTPBearer(auto_error=False, scheme_name="BearerAuth")
router = APIRouter(prefix="/api/v1/auth", tags=["Sesión"])


class LoginRequest(BaseModel):
    correo: str = Field(min_length=1)
    contrasena: SecretStr = Field(min_length=1)

    @field_validator("correo")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not value or "\x00" in value:
            raise ValueError("Correo requerido.")
        return value


class User(BaseModel):
    id: UUID
    nombre: str
    correo: EmailStr
    rol: Literal["participante", "organizador"]


class Session(BaseModel):
    usuario: User
    expira_en: datetime
    acceso_offline_hasta: datetime


class SessionResponse(BaseModel):
    sesion: Session


class LoginResponse(SessionResponse):
    token: str = Field(min_length=1)
    tipo_token: Literal["Bearer"]


class AuthenticatedSession(BaseModel):
    id: UUID
    usuario: User
    expira_en: datetime


def token_digest(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def session_payload(user: User, expires: datetime) -> Session:
    expires = expires.astimezone(timezone.utc)
    return Session(
        usuario=user,
        expira_en=expires,
        acceso_offline_hasta=min(expires, datetime.now(timezone.utc) + timedelta(hours=48)),
    )


def require_session(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> AuthenticatedSession:
    if credentials is None:
        raise ApiError(401, "SESION_INVALIDA", "Inicia sesión para continuar.")
    with connect() as db, db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(
            """SELECT s.id AS sesion_id, s.expira_en, s.revocada_en,
                      u.id, u.nombre, u.correo, u.rol
               FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
               WHERE s.token_hash = %s""",
            (token_digest(credentials.credentials),),
        )
        row = cursor.fetchone()
    if row is None or row["revocada_en"] is not None:
        raise ApiError(401, "SESION_INVALIDA", "Inicia sesión para continuar.")
    if row["expira_en"] <= datetime.now(timezone.utc):
        raise ApiError(401, "SESION_EXPIRADA", "Tu sesión venció.")
    return AuthenticatedSession(
        id=row["sesion_id"], usuario=User.model_validate(row), expira_en=row["expira_en"]
    )


def require_tournament_member(
    torneo_id: UUID,
    session: Annotated[AuthenticatedSession, Depends(require_session)],
) -> AuthenticatedSession:
    with connect() as db:
        ensure_tournament_member(db, torneo_id, session.usuario.id)
    return session


def ensure_tournament_member(db: Connection, tournament_id: UUID, user_id: UUID) -> None:
    member = db.execute(
        "SELECT 1 FROM torneo_miembros WHERE torneo_id = %s AND usuario_id = %s",
        (tournament_id, user_id),
    ).fetchone()
    if member is None:
        raise ApiError(404, "TORNEO_NO_ENCONTRADO", "El torneo no está disponible.")


def ensure_tournament_organizer(db: Connection, tournament_id: UUID, user_id: UUID) -> None:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(
            """SELECT u.rol FROM torneo_miembros m JOIN usuarios u ON u.id = m.usuario_id
               WHERE m.torneo_id = %s AND m.usuario_id = %s FOR SHARE OF m, u""",
            (tournament_id, user_id),
        )
        member = cursor.fetchone()
    if member is None:
        raise ApiError(404, "TORNEO_NO_ENCONTRADO", "El torneo no está disponible.")
    if member["rol"] != "organizador":
        raise ApiError(403, "PERMISO_DENEGADO", "Solo el organizador puede registrar marcadores.")


def require_tournament_organizer(
    session: Annotated[AuthenticatedSession, Depends(require_tournament_member)],
) -> AuthenticatedSession:
    if session.usuario.rol != "organizador":
        raise ApiError(403, "PERMISO_DENEGADO", "Solo el organizador puede registrar marcadores.")
    return session


@router.post("/login", response_model=LoginResponse, responses={
    401: {"model": ErrorResponse}, 422: {"model": ErrorResponse},
    500: {"model": ErrorResponse}, 503: {"model": ErrorResponse},
})
def login(body: LoginRequest) -> LoginResponse:
    with connect() as db, db.cursor(row_factory=dict_row) as cursor:
        cursor.execute("SELECT * FROM usuarios WHERE correo = %s", (body.correo,))
        row = cursor.fetchone()
        stored_hash = row["contrasena_hash"] if row else dummy_hash
        try:
            password_hasher.verify(stored_hash, body.contrasena.get_secret_value())
        except (VerificationError, InvalidHashError):
            raise ApiError(401, "CREDENCIALES_INVALIDAS", "Credenciales incorrectas.") from None
        if row is None:
            raise ApiError(401, "CREDENCIALES_INVALIDAS", "Credenciales incorrectas.")
        user = User.model_validate(row)
        if password_hasher.check_needs_rehash(stored_hash):
            cursor.execute(
                "UPDATE usuarios SET contrasena_hash = %s WHERE id = %s",
                (password_hasher.hash(body.contrasena.get_secret_value()), row["id"]),
            )
        token = secrets.token_urlsafe(32)
        expires = datetime.now(timezone.utc) + timedelta(days=7)
        cursor.execute(
            "INSERT INTO sesiones (usuario_id, token_hash, expira_en) VALUES (%s, %s, %s)",
            (row["id"], token_digest(token), expires),
        )
    return LoginResponse(token=token, tipo_token="Bearer", sesion=session_payload(user, expires))


@router.get("/session", response_model=SessionResponse, responses={
    401: {"model": ErrorResponse}, 500: {"model": ErrorResponse}, 503: {"model": ErrorResponse},
})
def get_session(
    session: Annotated[AuthenticatedSession, Depends(require_session)],
) -> SessionResponse:
    return SessionResponse(sesion=session_payload(session.usuario, session.expira_en))


@router.delete("/session", status_code=204, response_class=Response, responses={
    401: {"model": ErrorResponse}, 500: {"model": ErrorResponse}, 503: {"model": ErrorResponse},
})
def logout(session: Annotated[AuthenticatedSession, Depends(require_session)]) -> Response:
    with connect() as db:
        db.execute(
            "UPDATE sesiones SET revocada_en = COALESCE(revocada_en, now()) WHERE id = %s",
            (session.id,),
        )
    return Response(status_code=204)
