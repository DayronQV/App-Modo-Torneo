"""Minimal football-data.org v4 client with header-based throttling.

The API key is read only from the FOOTBALL_DATA_API_KEY environment variable. It is sent in
the X-Auth-Token header and never appears in messages, logs or exceptions.
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any

BASE_URL = "https://api.football-data.org/v4"
API_KEY_ENV = "FOOTBALL_DATA_API_KEY"

# The free plan allows 10 calls per minute; one call every 6.5 s stays under it.
MIN_INTERVAL_SECONDS = 6.5
REQUEST_TIMEOUT_SECONDS = 20
MAX_RETRIES = 2
DEFAULT_RATE_WAIT_SECONDS = 60.0
MAX_RATE_WAIT_SECONDS = 90.0
# Documented response headers: calls left in the current minute and seconds until it resets.
REMAINING_HEADER = "x-requests-available-minute"
RESET_HEADER = "x-requestcounter-reset"

_COMPETITION_CODE = re.compile(r"^[A-Z0-9]{2,5}$")
_PLACEHOLDER_PREFIXES = ("cambiar", "tu-clave", "your-", "changeme")


class FootballDataError(Exception):
    """Error with a message safe to show to the user (it never contains the key)."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Refuse redirects so the token header is never forwarded to another host."""

    def redirect_request(self, *args, **kwargs):
        return None


def _default_opener() -> Callable[..., Any]:
    return urllib.request.build_opener(_NoRedirect()).open


def read_api_key(environ=os.environ) -> str:
    key = (environ.get(API_KEY_ENV) or "").strip()
    if not key or key.lower().startswith(_PLACEHOLDER_PREFIXES):
        raise FootballDataError(
            f"Falta la clave de football-data.org. Define {API_KEY_ENV} en el archivo .env "
            "de la raíz y recrea el servicio con `docker compose up -d api`."
        )
    return key


def _error_for_status(status: int) -> FootballDataError:
    if status == 400:
        message = "football-data.org rechazó la petición (400): revisa la competición y la temporada."
    elif status == 401:
        message = f"football-data.org no aceptó la clave (401): revisa {API_KEY_ENV}."
    elif status == 403:
        message = (
            "El plan gratuito no incluye esa competición o temporada (403). "
            "Consulta docs/FOOTBALL_DATA.md para ver la cobertura."
        )
    elif status == 404:
        message = "football-data.org no encontró la competición o la temporada (404)."
    elif status == 429:
        message = "football-data.org limitó las peticiones (429) y los reintentos se agotaron."
    elif status >= 500:
        message = f"football-data.org tuvo un error del servidor ({status}). Inténtalo más tarde."
    else:
        message = f"Respuesta inesperada de football-data.org ({status})."
    return FootballDataError(message, status)


def _number(headers, name: str) -> float | None:
    raw = None
    if headers is not None:
        # Header names are case-insensitive; compare them in lowercase.
        raw = next((value for key, value in headers.items() if key.lower() == name), None)
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return None
    return value if value >= 0 else None


class FootballDataClient:
    def __init__(
        self,
        api_key: str,
        *,
        opener: Callable[..., Any] | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        min_interval: float = MIN_INTERVAL_SECONDS,
        timeout: float = REQUEST_TIMEOUT_SECONDS,
        max_retries: int = MAX_RETRIES,
        log: Callable[[str], None] | None = None,
    ):
        self._api_key = api_key
        self._opener = opener or _default_opener()
        self._sleep = sleep
        self._clock = clock
        self._min_interval = min_interval
        self._timeout = timeout
        self._max_retries = max_retries
        self._log = log or (lambda message: None)
        self._last_request_at: float | None = None
        self._remaining: float | None = None
        self._reset_in: float | None = None

    @classmethod
    def from_environment(cls, **options) -> "FootballDataClient":
        return cls(read_api_key(), **options)

    def get_matches(self, competition: str, season: int) -> dict[str, Any]:
        """Fixtures of one competition and season (season = start year, e.g. 2025)."""
        if not _COMPETITION_CODE.fullmatch(competition):
            raise FootballDataError("El código de competición debe ser como PL, PD o CL.")
        if not 1900 <= season <= 2200:
            raise FootballDataError("La temporada debe ser el año de inicio, por ejemplo 2025.")
        return self._get(f"/competitions/{competition}/matches?season={season}")

    def _wait_before_request(self) -> None:
        now = self._clock()
        wait = 0.0
        if self._last_request_at is not None:
            wait = self._min_interval - (now - self._last_request_at)
        if self._remaining is not None and self._remaining < 1 and self._reset_in is not None:
            wait = max(wait, self._reset_in + 1)
        if wait > 0:
            self._log(f"Esperando {wait:.0f} s para respetar el límite de football-data.org.")
            self._sleep(wait)

    def _remember_limits(self, headers) -> None:
        remaining = _number(headers, REMAINING_HEADER)
        reset = _number(headers, RESET_HEADER)
        if remaining is not None:
            self._remaining = remaining
            self._reset_in = reset

    def _get(self, path: str) -> dict[str, Any]:
        attempt = 0
        while True:
            self._wait_before_request()
            request = urllib.request.Request(
                BASE_URL + path,
                headers={"X-Auth-Token": self._api_key, "Accept": "application/json"},
            )
            self._last_request_at = self._clock()
            try:
                with self._opener(request, timeout=self._timeout) as response:
                    self._remember_limits(response.headers)
                    return self._parse(response.read())
            except urllib.error.HTTPError as error:
                self._remember_limits(error.headers)
                status = error.code
                if status == 429 and attempt < self._max_retries:
                    attempt += 1
                    wait = min(self._rate_wait(error.headers), MAX_RATE_WAIT_SECONDS)
                    self._log(f"Límite alcanzado (429). Reintento {attempt} en {wait:.0f} s.")
                    self._sleep(wait)
                    self._remaining = None
                    continue
                raise _error_for_status(status) from None
            except TimeoutError:
                raise FootballDataError("football-data.org no respondió a tiempo.") from None
            except urllib.error.URLError:
                raise FootballDataError(
                    "No se pudo conectar con football-data.org. Revisa la conexión a Internet."
                ) from None
            except OSError:
                raise FootballDataError("Falló la conexión con football-data.org.") from None

    @staticmethod
    def _rate_wait(headers) -> float:
        retry_after = _number(headers, "retry-after")
        reset = _number(headers, RESET_HEADER)
        wait = retry_after if retry_after is not None else reset
        return (wait if wait is not None else DEFAULT_RATE_WAIT_SECONDS) + 1

    @staticmethod
    def _parse(body: bytes) -> dict[str, Any]:
        try:
            data = json.loads(body)
        except (ValueError, UnicodeDecodeError):
            raise FootballDataError("football-data.org devolvió una respuesta que no es JSON.") from None
        if not isinstance(data, dict):
            raise FootballDataError("football-data.org devolvió una respuesta con formato inesperado.")
        return data
