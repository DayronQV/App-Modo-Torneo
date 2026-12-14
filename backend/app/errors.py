import logging
from typing import Literal

import psycopg
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

logger = logging.getLogger(__name__)


class FieldError(BaseModel):
    campo: str
    motivo: str


class ErrorDetail(BaseModel):
    codigo: Literal[
        "CREDENCIALES_INVALIDAS", "SESION_INVALIDA", "SESION_EXPIRADA",
        "PERMISO_DENEGADO", "TORNEO_NO_ENCONTRADO", "PARTIDO_NO_ENCONTRADO",
        "CONFLICTO_VERSION", "VALIDACION", "ERROR_INTERNO", "SERVICIO_NO_DISPONIBLE",
    ]
    mensaje: str
    detalles: list[FieldError]


class ErrorResponse(BaseModel):
    error: ErrorDetail


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message


async def api_error_handler(request: Request, error: ApiError) -> JSONResponse:
    headers = {"WWW-Authenticate": "Bearer"} if error.status == 401 else None
    log_level = logging.WARNING if error.status >= 500 else logging.INFO
    logger.log(
        log_level,
        "api_error method=%s path=%s status=%d codigo=%s",
        request.method,
        request.url.path,
        error.status,
        error.code,
    )
    return JSONResponse(
        status_code=error.status,
        content={"error": {"codigo": error.code, "mensaje": error.message, "detalles": []}},
        headers=headers,
    )


async def validation_error_handler(request: Request, error: RequestValidationError) -> JSONResponse:
    # Evitar incluir el valor rechazado, que puede ser una contraseña o un token.
    details = [
        {"campo": ".".join(str(part) for part in entry["loc"][1:]), "motivo": "Valor inválido."}
        for entry in error.errors()
    ]
    logger.info(
        "validation_error method=%s path=%s status=422 fields=%d",
        request.method,
        request.url.path,
        len(details),
    )
    return JSONResponse(status_code=422, content={
        "error": {"codigo": "VALIDACION", "mensaje": "Corrige los datos enviados.", "detalles": details},
    })


async def database_error_handler(request: Request, error: psycopg.Error) -> JSONResponse:
    logger.warning("Fallo de base de datos: %s", type(error).__name__)
    return await api_error_handler(
        request, ApiError(503, "SERVICIO_NO_DISPONIBLE", "El servicio no está disponible.")
    )


async def unexpected_error_handler(request: Request, error: Exception) -> JSONResponse:
    logger.error("Fallo interno: %s", type(error).__name__)
    return await api_error_handler(
        request, ApiError(500, "ERROR_INTERNO", "La operación no pudo completarse.")
    )
