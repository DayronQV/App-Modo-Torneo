import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api, setTokenProvider } from '@/data/remote';
import { createMemoryStorage, isOrganizer, isSessionActive, toSession, type Session, type SessionStorage } from './session';

type SessionContextValue = {
  session: Session | null;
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
  const store = useRef(storage ?? createMemoryStorage()).current;
  const [session, setSession] = useState<Session | null>(null);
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

  // Drop the session locally once the server expiry passes.
  useEffect(() => {
    if (!session) return;
    const wait = session.expiresAt - Date.now();
    if (wait <= 0) {
      apply(null);
      return;
    }
    const timer = setTimeout(() => apply(null), Math.min(wait, MAX_TIMEOUT));
    return () => clearTimeout(timer);
  }, [session, apply]);

  const signIn = useCallback(
    async (credentials: { correo: string; contrasena: string }) => {
      const response = await api.login({ correo: credentials.correo.trim(), contrasena: credentials.contrasena });
      const next = toSession(response);
      await store.save(next);
      apply(next);
      setFirstDownloadPending(true);
    },
    [apply, store],
  );

  const signOut = useCallback(async () => {
    const hadToken = tokenRef.current !== null;
    try {
      // Best effort: the local state is cleared even when the server is unreachable.
      if (hadToken) await api.logout();
    } catch {
      // Network failure or an already revoked session: nothing else to do.
    } finally {
      await store.clear();
      apply(null);
      setFirstDownloadPending(false);
    }
  }, [apply, store]);

  const value = useMemo<SessionContextValue>(() => {
    const active = isSessionActive(session) ? session : null;
    return {
      session: active,
      isOrganizer: isOrganizer(active),
      firstDownloadPending,
      dismissFirstDownload: () => setFirstDownloadPending(false),
      signIn,
      signOut,
    };
  }, [session, firstDownloadPending, signIn, signOut]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
