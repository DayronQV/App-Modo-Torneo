import { ApiError } from './errors.ts';

export const API_PREFIX = '/api/v1';
export const DEFAULT_TIMEOUT_MS = 8000;

/**
 * Validates the value of EXPO_PUBLIC_API_URL: an origin only (scheme, host and
 * optional port). The /api/v1 prefix is appended by the client, never here.
 */
export function parseApiOrigin(raw: string | undefined, options: { requireHttps?: boolean } = {}): string {
  const value = raw?.trim();
  if (!value) throw new ApiError('config', { mensaje: 'EXPO_PUBLIC_API_URL no está configurada.' });

  let url: URL;
  try {
    url = new URL(value);
  } catch (cause) {
    throw new ApiError('config', { mensaje: 'EXPO_PUBLIC_API_URL no es una URL válida.', cause });
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ApiError('config', { mensaje: 'EXPO_PUBLIC_API_URL debe usar http o https.' });
  }
  if (options.requireHttps && url.protocol !== 'https:') {
    throw new ApiError('config', { mensaje: 'La compilación de entrega requiere una URL HTTPS.' });
  }
  if (url.username || url.password) {
    throw new ApiError('config', { mensaje: 'EXPO_PUBLIC_API_URL no debe incluir credenciales.' });
  }
  if (url.search || url.hash || url.pathname.replace(/\/+$/, '') !== '') {
    throw new ApiError('config', {
      mensaje: 'EXPO_PUBLIC_API_URL debe contener solo el origen, sin ruta ni /api/v1.',
    });
  }
  return url.origin;
}

/** Joins origin and path; versioned routes get the /api/v1 prefix exactly once. */
export function buildUrl(origin: string, path: string, versioned: boolean): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${versioned ? API_PREFIX : ''}${clean}`;
}
