import { isApiError } from '../../data/remote/errors.ts';
import type { SessionResponse } from '../../data/remote/schemas.ts';
import type { Session } from './session.ts';

/**
 * Offline access policy (issue #1). The stored session may be used without
 * contacting the server only when ALL of these hold:
 *  1. there is a stored session (first start or after sign-out: log in online),
 *  2. the session itself is still valid (`expiresAt` is in the future),
 *  3. the offline permission is still valid (`offlineUntil` is in the future),
 *  4. a successful snapshot download exists for this account in SQLite.
 */
export type OfflineDenial = 'no-session' | 'session-expired' | 'offline-window-expired' | 'no-download';

export type OfflineDecision = { allowed: true } | { allowed: false; reason: OfflineDenial };

export function checkOfflineAccess(input: {
  session: Session | null;
  hasDownload: boolean;
  now: number;
}): OfflineDecision {
  const { session, hasDownload, now } = input;
  if (!session) return { allowed: false, reason: 'no-session' };
  if (session.expiresAt <= now) return { allowed: false, reason: 'session-expired' };
  if (session.offlineUntil <= now) return { allowed: false, reason: 'offline-window-expired' };
  if (!hasDownload) return { allowed: false, reason: 'no-download' };
  return { allowed: true };
}

const REJECTED_CODES = new Set(['SESION_INVALIDA', 'SESION_EXPIRADA']);

/**
 * Outcome of a failed `GET /auth/session`.
 * - `invalid`: the server rejected the session (401 SESION_INVALIDA / SESION_EXPIRADA): clear it.
 * - `cancelled`: the call was aborted by us (sign-out, account switch): ignore the outcome.
 * - `keep`: no network, timeout, 5xx, unexpected body or any other error: keep the local session
 *   for as long as its own deadlines allow.
 */
export function classifyValidationError(error: unknown): 'invalid' | 'cancelled' | 'keep' {
  if (!isApiError(error)) return 'keep';
  if (error.kind === 'cancelled') return 'cancelled';
  if (error.kind === 'http' && error.status === 401 && error.codigo !== undefined && REJECTED_CODES.has(error.codigo)) {
    return 'invalid';
  }
  return 'keep';
}

/** Applies a `GET /auth/session` response to the stored session. The token never changes. */
export function refreshSession(session: Session, response: SessionResponse): Session | null {
  const { usuario, expira_en, acceso_offline_hasta } = response.sesion;
  // A different account behind the same token is not something to trust.
  if (usuario.id !== session.user.id) return null;
  return {
    token: session.token,
    user: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo, rol: usuario.rol },
    expiresAt: Date.parse(expira_en),
    offlineUntil: Date.parse(acceso_offline_hasta),
  };
}
