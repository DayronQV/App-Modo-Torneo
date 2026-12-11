/** Failure categories exposed by the HTTP client. */
export type ApiErrorKind =
  | 'config' // EXPO_PUBLIC_API_URL missing or invalid
  | 'no-session' // protected route called without a token
  | 'network' // no connection reached the server
  | 'timeout' // no complete response within the time limit
  | 'cancelled' // aborted by the caller (logout, account switch)
  | 'unavailable' // server answered 5xx
  | 'invalid-response' // body is not JSON or does not match the schema
  | 'http'; // business error (4xx) in the contract error format

export type ApiErrorDetail = { campo: string; motivo: string };

export type ApiErrorInit = {
  status?: number;
  codigo?: string;
  mensaje?: string;
  detalles?: ApiErrorDetail[];
  cause?: unknown;
};

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  /** Contract error code, e.g. CONFLICTO_VERSION. */
  readonly codigo?: string;
  /** Message sent by the server, if any. */
  readonly mensaje?: string;
  /** Field-level details, empty when the error is not field specific. */
  readonly detalles: ApiErrorDetail[];

  constructor(kind: ApiErrorKind, init: ApiErrorInit = {}) {
    super(init.mensaje ?? kind, init.cause === undefined ? undefined : { cause: init.cause });
    this.name = 'ApiError';
    this.kind = kind;
    this.status = init.status;
    this.codigo = init.codigo;
    this.mensaje = init.mensaje;
    this.detalles = init.detalles ?? [];
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
