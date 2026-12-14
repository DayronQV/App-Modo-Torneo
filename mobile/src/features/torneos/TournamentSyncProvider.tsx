import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api } from '@/data/remote';
import { useSession } from '@/features/auth';
import { getAccountRepository } from '@/features/auth/localAccount';
import { notifyLocalDataChanged } from './localEvents';
import {
  createTournamentSyncManager,
  type CatalogSyncResult,
  type SnapshotSyncResult,
  type SyncActivityState,
} from './syncManager';

type TournamentSyncContextValue = {
  syncingCatalog: boolean;
  isSyncingTournament: (tournamentId: string | undefined) => boolean;
  /** Runs after login: loads the catalog and downloads the snapshot automatically when there is one tournament. */
  initialDownload: () => Promise<CatalogSyncResult>;
  /** Manual refresh on Home: validates session, updates catalog and refreshes the featured tournament. */
  refreshHome: () => Promise<CatalogSyncResult>;
  /** Manual refresh or first download of a single tournament snapshot. */
  syncTournament: (tournamentId: string, options?: { validateSession?: boolean }) => Promise<SnapshotSyncResult>;
};

const TournamentSyncContext = createContext<TournamentSyncContextValue | null>(null);

export function TournamentSyncProvider({ children }: { children: ReactNode }) {
  const { session, validateSession, invalidateIfUnauthorized } = useSession();

  const validateRef = useRef(validateSession);
  validateRef.current = validateSession;
  const invalidateRef = useRef(invalidateIfUnauthorized);
  invalidateRef.current = invalidateIfUnauthorized;

  const manager = useRef(
    createTournamentSyncManager({
      fetchCatalog: (token, signal) => api.listTournaments({ token, signal }),
      fetchSnapshot: (tournamentId, token, signal) => api.getSnapshot(tournamentId, { token, signal }),
      validateSession: (signal) => validateRef.current(signal),
      getRepository: getAccountRepository,
      onSessionInvalid: async (error) => {
        await invalidateRef.current(error);
      },
      onDataChanged: notifyLocalDataChanged,
    }),
  ).current;

  const [activity, setActivity] = useState<SyncActivityState>(() => manager.getState());

  useEffect(() => manager.subscribe(() => setActivity(manager.getState())), [manager]);

  useEffect(() => {
    manager.setActiveSession(session ? { userId: session.user.id, token: session.token } : null);
  }, [manager, session?.user.id, session?.token]);

  useEffect(() => () => manager.setActiveSession(null), [manager]);

  const initialDownload = useCallback(
    () => manager.syncCatalog({ validateSession: false, autoDownloadSingle: true }),
    [manager],
  );

  const refreshHome = useCallback(
    () => manager.syncCatalog({ validateSession: true, refreshFeatured: true }),
    [manager],
  );

  const syncTournament = useCallback(
    (tournamentId: string, options?: { validateSession?: boolean }) => manager.syncTournament(tournamentId, options),
    [manager],
  );

  const isSyncingTournament = useCallback(
    (tournamentId: string | undefined) =>
      typeof tournamentId === 'string' && activity.syncingTournaments.has(tournamentId.toLowerCase()),
    [activity.syncingTournaments],
  );

  const value = useMemo<TournamentSyncContextValue>(
    () => ({
      syncingCatalog: activity.syncingCatalog,
      isSyncingTournament,
      initialDownload,
      refreshHome,
      syncTournament,
    }),
    [activity.syncingCatalog, isSyncingTournament, initialDownload, refreshHome, syncTournament],
  );

  return <TournamentSyncContext.Provider value={value}>{children}</TournamentSyncContext.Provider>;
}

export function useTournamentSync(): TournamentSyncContextValue {
  const value = useContext(TournamentSyncContext);
  if (!value) throw new Error('useTournamentSync must be used inside TournamentSyncProvider');
  return value;
}
