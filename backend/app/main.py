import logging

import psycopg
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError

from .database import connect
from .auth import router as auth_router
from .tournaments import router as tournament_router
from .errors import (
    ApiError, api_error_handler, database_error_handler,
    unexpected_error_handler, validation_error_handler,
)

app = FastAPI(title="Modo Torneo API", version="0.1.0")
logger = logging.getLogger(__name__)
app.add_exception_handler(ApiError, api_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.add_exception_handler(psycopg.Error, database_error_handler)
app.add_exception_handler(Exception, unexpected_error_handler)
app.include_router(auth_router)
app.include_router(tournament_router)


@app.middleware("http")
async def handle_errors_and_session_cache(request: Request, call_next):
    try:
        response = await call_next(request)
    except Exception as error:
        # Responder antes de que el servidor registre una excepción con datos internos.
        response = await unexpected_error_handler(request, error)
    if request.url.path.startswith("/api/v1/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health", responses={503: {"description": "Base de datos no disponible"}})
def health() -> dict[str, str]:
    try:
        with connect() as connection:
            connection.execute("SELECT 1")
    except psycopg.Error as error:
        logger.warning("No se pudo verificar PostgreSQL: %s", type(error).__name__)
        raise HTTPException(status_code=503, detail="Base de datos no disponible") from error

    return {"status": "ok"}
