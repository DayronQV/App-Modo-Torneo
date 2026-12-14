import type { SessionResponse } from '../../data/remote/schemas.ts';
import { checkOfflineAccess, classifyValidationError, refreshSession } from './offlinePolicy.ts';
import type { Session, SessionStorage } from './session.ts';

/** Everything the manager needs from the outside; faked in tests. */
export type SessionManagerDeps = {
  storage: SessionStorage;
  /** `GET /auth/session` with an explicit token. */
  fetchSession(token: string, signal: AbortSignal): Promise<SessionResponse>;
  /** `DELETE /auth/session` with an explicit token. */
  revokeSession(token: string): Promise<void>;
  /** True when SQLite holds a successful download for this account. */
  hasDownload(userId: string): Promise<boolean>;
  /** Deletes every private row of this account and blocks its repository handles. */
  purgeAccount(userId: string): Promise<void>;
  /** Blocks repository handles without deleting the copy (expired or rejected session). */
  releaseAccount(): void | Promise<void>;
  now?: () => number;
};

export type SignOutResult = {
  /** Credentials, state and private data are gone when this settles. */
  local: Promise<void>;
  /** Best-effort server revocation with the closing session's own token. Never rejects. */
  revoked: Promise<void>;
};

export type SessionValidationResult =
  | { status: 'valid'; session: Session }
  | { status: 'invalid'; error?: unknown }
  | { status: 'unreachable'; error: unknown }
  | { status: 'stale' };

/**
 * Owns the lifecycle of the persisted session: restore, validate, sign in and sign out.
 * Plain TypeScript with injected dependencies so it can be tested without Expo.
 * An epoch counter plus an AbortController discard late results after a sign-out or an
 * account switch.
 */
export function createSessionManager(deps: SessionManagerDeps) {
  const now = deps.now ?? Date.now;
  let epoch = 0;
  let controller = new AbortController();
  let current: Session | null = null;

  /** Starts a new epoch: pending work of the previous one is aborted and ignored. */
  function begin() {
    controller.abort();
    controller = new AbortController();
    return { id: ++epoch, signal: controller.signal };
  }

  function linkSignal(external?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
    if (!external) return { signal: controller.signal, cleanup: () => {} };
    const combined = new AbortController();
    const abort = () => combined.abort();
    if (controller.signal.aborted || external.aborted) {
      combined.abort();
      return { signal: combined.signal, cleanup: () => {} };
    }
    controller.signal.addEventListener('abort', abort, { once: true });
    external.addEventListener('abort', abort, { once: true });
    return {
      signal: combined.signal,
      cleanup: () => {
        controller.signal.removeEventListener('abort', abort);
        external.removeEventListener('abort', abort);
      },
    };
  }

  async function clearCredentials() {
    try {
      await deps.storage.clear();
    } catch {
      // Keep going: state and data must still be cleared.
    }
  }

  async function release() {
    try {
      await deps.releaseAccount();
    } catch {
      // Handles are already blocked by the next account or by a sign-out.
    }
  }

  /** Drops credentials and blocks the account, keeping its downloaded copy. */
  async function drop() {
    current = null;
    await clearCredentials();
    await release();
  }

  /**
   * Restores the stored session when the policy allows it.
   * Resolves with the session to show first; `onChange` receives later changes made by the
   * background validation (refreshed deadlines, or `null` when the server rejects it).
   */
  async function restore(onChange: (session: Session | null) => void): Promise<Session | null> {
    const ctx = begin();
    let stored: Session | null = null;
    try {
      stored = await deps.storage.load();
    } catch {
      stored = null;
    }
    if (ctx.id !== epoch) return null;
    if (!stored) return null;

    if (stored.expiresAt <= now()) {
      await drop();
      return null;
    }

    let downloaded = false;
    try {
      downloaded = await deps.hasDownload(stored.user.id);
    } catch {
      downloaded = false;
    }
    if (ctx.id !== epoch) return null;

    const offline = checkOfflineAccess({ session: stored, hasDownload: downloaded, now: now() });

    async function validate(session: Session): Promise<'valid' | 'invalid' | 'unreachable' | 'stale'> {
      try {
        const response = await deps.fetchSession(session.token, ctx.signal);
        if (ctx.id !== epoch) return 'stale';
        const refreshed = refreshSession(session, response);
        if (!refreshed) return 'invalid';
        try {
          await deps.storage.save(refreshed);
        } catch {
          // The in-memory session is still correct; the next open validates again.
        }
        if (ctx.id !== epoch) return 'stale';
        current = refreshed;
        return 'valid';
      } catch (error) {
        if (ctx.id !== epoch) return 'stale';
        const outcome = classifyValidationError(error);
        if (outcome === 'invalid') return 'invalid';
        return 'unreachable';
      }
    }

    if (offline.allowed) {
      // Show the local copy right away and validate in the background.
      current = stored;
      void validate(stored).then(async (result) => {
        if (ctx.id !== epoch) return;
        if (result === 'valid') onChange(current);
        else if (result === 'invalid') {
          await drop();
          if (ctx.id === epoch) onChange(null);
        }
      });
      return stored;
    }

    // Offline access is not allowed (window expired or nothing downloaded): only a successful
    // online validation can restore the session. Anything else requires a new login.
    const result = await validate(stored);
    if (result === 'stale') return null;
    if (result === 'valid') return current;
    await drop();
    return null;
  }

  async function signIn(next: Session): Promise<void> {
    const previous = current;
    begin();
    current = null;
    if (previous && previous.user.id !== next.user.id) {
      // Switching accounts: nothing of the previous user may remain reachable.
      try {
        await deps.purgeAccount(previous.user.id);
      } catch {
        await release();
      }
    } else if (previous) {
      // Same account signing in again: invalidate handles from the prior session.
      await release();
    }
    await deps.storage.save(next);
    current = next;
  }

  /**
   * Re-validates the active session against `GET /auth/session` (used before manual refresh).
   * Updates `offlineUntil` on success, drops credentials on 401 session errors, and keeps the
   * local session intact on connectivity or server failures.
   */
  async function validateActive(
    onChange: (session: Session | null) => void,
    signal?: AbortSignal,
  ): Promise<SessionValidationResult> {
    const active = current;
    const expectedEpoch = epoch;
    if (!active) return { status: 'stale' };
    const linked = linkSignal(signal);
    try {
      const response = await deps.fetchSession(active.token, linked.signal);
      if (expectedEpoch !== epoch || current?.token !== active.token) return { status: 'stale' };
      const refreshed = refreshSession(active, response);
      if (!refreshed) {
        await drop();
        if (expectedEpoch === epoch) onChange(null);
        return { status: 'invalid' };
      }
      try {
        await deps.storage.save(refreshed);
      } catch {
        // Keep the refreshed in-memory session even if persistence fails.
      }
      if (expectedEpoch !== epoch || current?.token !== active.token) return { status: 'stale' };
      current = refreshed;
      onChange(refreshed);
      return { status: 'valid', session: refreshed };
    } catch (error) {
      if (expectedEpoch !== epoch || current?.token !== active.token) return { status: 'stale' };
      const outcome = classifyValidationError(error);
      if (outcome === 'cancelled') return { status: 'stale' };
      if (outcome === 'invalid') {
        await drop();
        if (expectedEpoch === epoch) onChange(null);
        return { status: 'invalid', error };
      }
      return { status: 'unreachable', error };
    } finally {
      linked.cleanup();
    }
  }

  /** Drops the active session if a protected API call returned 401 SESION_INVALIDA / SESION_EXPIRADA. */
  async function invalidateIfUnauthorized(
    error: unknown,
    onChange: (session: Session | null) => void,
  ): Promise<boolean> {
    if (classifyValidationError(error) !== 'invalid') return false;
    const expectedEpoch = epoch;
    if (!current) return true;
    begin();
    await drop();
    if (epoch === expectedEpoch + 1) onChange(null);
    return true;
  }

  /** Called when the server expiry passes. Keeps the downloaded copy. */
  async function expire(session: Session): Promise<void> {
    if (current?.token !== session.token) return;
    begin();
    await drop();
  }

  /**
   * Closes the current session. The synchronous prefix already invalidates it, so callers can
   * update UI state right after calling. Order: local clear first, server revocation after.
   */
  function signOut(): SignOutResult {
    const closing = current;
    current = null;
    begin();
    if (!closing) {
      return { local: clearCredentials(), revoked: Promise.resolve() };
    }
    const local = (async () => {
      await clearCredentials();
      try {
        await deps.purgeAccount(closing.user.id);
      } catch {
        await release();
      }
    })();
    const revoked = local.then(async () => {
      try {
        await deps.revokeSession(closing.token);
      } catch {
        // Offline, timeout or already revoked: the token is discarded either way.
      }
    });
    return { local, revoked };
  }

  return { restore, signIn, signOut, expire, validateActive, invalidateIfUnauthorized, current: () => current };
}

export type SessionManager = ReturnType<typeof createSessionManager>;
