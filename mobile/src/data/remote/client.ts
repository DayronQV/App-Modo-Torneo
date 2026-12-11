import type { ZodType } from 'zod';

import { buildUrl, DEFAULT_TIMEOUT_MS, parseApiOrigin } from './config.ts';
import { ApiError } from './errors.ts';
import { errorEnvelopeSchema } from './schemas.ts';

export type TokenProvider = () => string | null | undefined | Promise<string | null | undefined>;

export type ApiClientOptions = {
  /** Raw EXPO_PUBLIC_API_URL value (origin only). */
  baseUrl: string | undefined;
  /** Returns the current session token. Wired to SecureStore by a later task. */
  getToken?: TokenProvider;
  timeoutMs?: number;
  requireHttps?: boolean;
  /** Injectable for tests. */
  fetch?: typeof fetch;
};

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Path under /api/v1 (or under the origin when `versioned` is false). */
  path: string;
  body?: unknown;
  /** Send the Bearer token. Defaults to true. */
  auth?: boolean;
  /** Explicit token; takes precedence over the provider. */
  token?: string;
  /** Prepend /api/v1. Defaults to true; /health is not versioned. */
  versioned?: boolean;
  /** Caller cancellation (logout, account switch). */
  signal?: AbortSignal;
};

export type ApiClient = {
  request<T>(options: RequestOptions & { schema: ZodType<T> }): Promise<T>;
  /** For routes that answer 204 with no body (DELETE /auth/session). */
  requestEmpty(options: RequestOptions): Promise<void>;
};

async function readText(response: Response): Promise<string> {
  return response.text();
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doFetch = options.fetch ?? fetch;

  async function send(request: RequestOptions, expectEmpty: boolean): Promise<string | null> {
    const origin = parseApiOrigin(options.baseUrl, { requireHttps: options.requireHttps });
    const url = buildUrl(origin, request.path, request.versioned ?? true);

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (request.auth ?? true) {
      const token = request.token ?? (await options.getToken?.());
      if (!token) throw new ApiError('no-session', { mensaje: 'No hay una sesión activa.' });
      headers.Authorization = `Bearer ${token}`;
    }
    let body: string | undefined;
    if (request.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(request.body);
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onCallerAbort = () => controller.abort();
    if (request.signal?.aborted) controller.abort();
    request.signal?.addEventListener('abort', onCallerAbort, { once: true });

    try {
      let response: Response;
      let text = '';
      try {
        if (controller.signal.aborted) throw new DOMException('aborted', 'AbortError');
        response = await doFetch(url, { method: request.method ?? 'GET', headers, body, signal: controller.signal });
        if (!(expectEmpty && response.status === 204)) text = await readText(response);
      } catch (cause) {
        if (timedOut) throw new ApiError('timeout', { mensaje: 'El servidor tardó demasiado en responder.', cause });
        if (controller.signal.aborted) throw new ApiError('cancelled', { mensaje: 'La solicitud fue cancelada.', cause });
        throw new ApiError('network', { mensaje: 'No se pudo conectar con el servidor.', cause });
      }

      if (response.status >= 500) throw failureFrom(response.status, text, 'unavailable');
      if (response.status >= 400) throw failureFrom(response.status, text, 'http');
      if (response.status < 200 || response.status >= 300) {
        throw new ApiError('invalid-response', { status: response.status, mensaje: 'Respuesta inesperada del servidor.' });
      }
      if (expectEmpty) {
        if (response.status !== 204) {
          throw new ApiError('invalid-response', { status: response.status, mensaje: 'Se esperaba una respuesta sin contenido.' });
        }
        return null;
      }
      if (response.status === 204) {
        throw new ApiError('invalid-response', { status: 204, mensaje: 'La respuesta no incluye contenido.' });
      }
      return text;
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  return {
    async request<T>(request: RequestOptions & { schema: ZodType<T> }): Promise<T> {
      const text = await send(request, false);
      let json: unknown;
      try {
        json = JSON.parse(text ?? '');
      } catch (cause) {
        throw new ApiError('invalid-response', { mensaje: 'La respuesta no es JSON válido.', cause });
      }
      const parsed = request.schema.safeParse(json);
      if (!parsed.success) {
        throw new ApiError('invalid-response', { mensaje: 'La respuesta no coincide con el contrato.', cause: parsed.error });
      }
      return parsed.data;
    },
    async requestEmpty(request: RequestOptions): Promise<void> {
      await send(request, true);
    },
  };
}

/** Builds the error for a 4xx/5xx answer, keeping codigo and detalles when the body follows the contract. */
function failureFrom(status: number, text: string, kind: 'http' | 'unavailable'): ApiError {
  let envelope: ReturnType<typeof errorEnvelopeSchema.safeParse> | undefined;
  try {
    envelope = errorEnvelopeSchema.safeParse(JSON.parse(text));
  } catch {
    envelope = undefined;
  }
  if (envelope?.success) {
    const { codigo, mensaje, detalles } = envelope.data.error;
    return new ApiError(kind, { status, codigo, mensaje, detalles });
  }
  // A 5xx without the contract body (proxy page, /health detail) is still "unavailable".
  if (kind === 'unavailable') return new ApiError('unavailable', { status });
  return new ApiError('invalid-response', { status, mensaje: 'Error del servidor con un formato inesperado.' });
}
