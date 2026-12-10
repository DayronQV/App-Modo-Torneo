import logging

import psycopg
from fastapi import FastAPI, HTTPException

from .database import connect

app = FastAPI(title="Modo Torneo API", version="0.1.0")
logger = logging.getLogger(__name__)


@app.get("/health", responses={503: {"description": "Base de datos no disponible"}})
def health() -> dict[str, str]:
    try:
        with connect() as connection:
            connection.execute("SELECT 1")
    except psycopg.Error as error:
        logger.warning("No se pudo verificar PostgreSQL: %s", type(error).__name__)
        raise HTTPException(status_code=503, detail="Base de datos no disponible") from error

    return {"status": "ok"}
