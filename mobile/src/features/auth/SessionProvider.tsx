import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api, setTokenProvider } from '@/data/remote';
import { hasDownload, purgeAccount, releaseAccount } from './localAccount';
import { secureSessionStorage } from './secureStoreBackend';
import { isOrganizer, isSessionActive, toSession, type Session, type SessionStorage } from './session';
import { createSessionManager } from './sessionManager';

type SessionContextValue = {
  session: Session | null;
  /** True while the stored session is being restored; guards must not redirect yet. */
  loading: boolean;
  isOrganizer: boolean;
  /** True right after a login until the first-download prompt is dismissed (issue #12). */
  firstDownloadPending: boolean;
  dismissFirstDownload: () => void;
  signIn: (credentials: { correo: string; contrasena: string }) => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

// setTimeout overflows above 2^31 - 1 ms.
const MAX_TIMEOUT = 2_147_483_647;

export function SessionProvider({ children, storage }: { children: ReactNode; storage?: SessionStorage }) {
  const manager = useRef(
    createSessionManager({
      storage: storage ?? secureSessionStorage,
      // The token is passed explicitly so a sign-out never revokes a later session.
      fetchSession: (token, signal) => api.getSession({ token, signal }),
      revokeSession: (token) => api.logout({ token }),
      hasDownload,
      purgeAccount,
      releaseAccount,
    }),
  ).current;
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [firstDownloadPending, setFirstDownloadPending] = useState(false);
  const tokenRef = useRef<string | null>(null);

  const apply = useCallback((next: Session | null) => {
    tokenRef.current = next?.token ?? null;
    setSession(next);
  }, []);

  useEffect(() => {
    setTokenProvider(() => tokenRef.current);
    return () => setTokenProvider(undefined);
  }, []);

  // Restore the stored session once. Policy and validation live in the session manager.
  useEffect(() => {
    let cancelled = false;
    manager
      .restore((next) => {
        if (!cancelled) apply(next);
      })
      .catch(() => null)
      .then((restored) => {
        if (cancelled) return;
        apply(restored);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [manager, apply]);

  // Drop the session locally once the server expiry passes.
  useEffect(() => {
    if (!session) return;
    const expire = () => {
      void manager.expire(session);
      apply(null);
    };
    const wait = session.expiresAt - Date.now();
    if (wait <= 0) {
      expire();
      return;
    }
    const timer = setTimeout(expire, Math.min(wait, MAX_TIMEOUT));
    return () => clearTimeout(timer);
  }, [session, apply, manager]);

  const signIn = useCallback(
    async (credentials: { correo: string; contrasena: string }) => {
      const response = await api.login({ correo: credentials.correo.trim(), contrasena: credentials.contrasena });
      const next = toSession(response);
      await manager.signIn(next);
      apply(next);
      setFirstDownloadPending(true);
    },
    [apply, manager],
  );

  const signOut = useCallback(async () => {
    // The manager invalidates the session synchronously; state follows at once. The server
    // revocation runs afterwards in the background with the closing session's own token.
    const { local } = manager.signOut();
    apply(null);
    setFirstDownloadPending(false);
    await local;
  }, [apply, manager]);

  const value = useMemo<SessionContextValue>(() => {
    const active = isSessionActive(session) ? session : null;
    return {
      session: active,
      loading,
      isOrganizer: isOrganizer(active),
      firstDownloadPending,
      dismissFirstDownload: () => setFirstDownloadPending(false),
      signIn,
      signOut,
    };
  }, [session, loading, firstDownloadPending, signIn, signOut]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
