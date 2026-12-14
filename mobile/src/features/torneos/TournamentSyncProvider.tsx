import { Image } from 'expo-image';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { api } from '@/data/remote';
import { useSession } from '@/features/auth';
import { getAccountRepository } from '@/features/auth/localAccount';
import { diagnosticLogger, useConnectivity } from '@/features/diagnostics';
import { prefetchCrests } from './crests';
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
  const { reportSuccess, reportFailure } = useConnectivity();

  const validateRef = useRef(validateSession);
  validateRef.current = validateSession;
  const invalidateRef = useRef(invalidateIfUnauthorized);
  invalidateRef.current = invalidateIfUnauthorized;
  const reportSuccessRef = useRef(reportSuccess);
  reportSuccessRef.current = reportSuccess;
  const reportFailureRef = useRef(reportFailure);
  reportFailureRef.current = reportFailure;

  const manager = useRef(
    createTournamentSyncManager({
      fetchCatalog: async (token, signal) => {
        const started = Date.now();
        try {
          const response = await api.listTournaments({ token, signal });
          reportSuccessRef.current('GET /torneos', Date.now() - started);
          return response;
        } catch (error) {
          await reportFailureRef.current('GET /torneos', error, Date.now() - started);
          throw error;
        }
      },
      fetchSnapshot: async (tournamentId, token, signal) => {
        const started = Date.now();
        try {
          const response = await api.getSnapshot(tournamentId, { token, signal });
          reportSuccessRef.current('GET /snapshot', Date.now() - started);
          return response;
        } catch (error) {
          await reportFailureRef.current('GET /snapshot', error, Date.now() - started);
          throw error;
        }
      },
      validateSession: async (signal) => {
        const started = Date.now();
        const result = await validateRef.current(signal);
        if (result.status === 'valid') {
          reportSuccessRef.current('GET /auth/session', Date.now() - started);
        } else if (result.status === 'unreachable' || result.status === 'invalid') {
          await reportFailureRef.current('GET /auth/session', result.error, Date.now() - started);
        }
        return result;
      },
      getRepository: getAccountRepository,
      onSessionInvalid: async (error) => {
        diagnosticLogger.record({
          type: 'session',
          action: 'invalidate',
          outcome: 'error',
          code: 'SESION_INVALIDA',
          detail: 'La sesión fue rechazada por el servidor.',
        });
        await invalidateRef.current(error);
      },
      onDataChanged: () => {
        diagnosticLogger.record({
          type: 'local-write',
          action: 'sqlite-sync-update',
          outcome: 'ok',
        });
        notifyLocalDataChanged();
      },
      onSnapshotSaved: (snapshot) => {
        prefetchCrests(snapshot, (urls) => Image.prefetch(urls, { cachePolicy: 'disk' }));
      },
    }),
  ).current;

  const [activity, setActivity] = useState<SyncActivityState>(() => manager.getState());

  useEffect(() => manager.subscribe(() => setActivity(manager.getState())), [manager]);

  useEffect(() => {
    manager.setActiveSession(session ? { userId: session.user.id, token: session.token } : null);
  }, [manager, session?.user.id, session?.token]);

  useEffect(() => () => manager.setActiveSession(null), [manager]);

  const initialDownload = useCallback(async () => {
    const started = Date.now();
    const result = await manager.syncCatalog({ validateSession: false, autoDownloadSingle: true });
    diagnosticLogger.record({
      type: 'sync',
      action: 'initial-download',
      outcome: result.status === 'ok' ? 'ok' : result.status === 'cancelled' ? 'cancelled' : 'error',
      durationMs: Date.now() - started,
    });
    return result;
  }, [manager]);

  const refreshHome = useCallback(async () => {
    const started = Date.now();
    const result = await manager.syncCatalog({ validateSession: true, refreshFeatured: true });
    diagnosticLogger.record({
      type: 'sync',
      action: 'refresh-home',
      outcome: result.status === 'ok' ? 'ok' : result.status === 'cancelled' ? 'cancelled' : 'error',
      durationMs: Date.now() - started,
    });
    return result;
  }, [manager]);

  const syncTournament = useCallback(
    async (tournamentId: string, options?: { validateSession?: boolean }) => {
      const started = Date.now();
      const result = await manager.syncTournament(tournamentId, options);
      diagnosticLogger.record({
        type: 'sync',
        action: 'sync-tournament',
        outcome: result.status === 'ok' ? 'ok' : result.status === 'cancelled' ? 'cancelled' : 'error',
        code: result.status === 'not-found' ? 'TORNEO_NO_ENCONTRADO' : undefined,
        durationMs: Date.now() - started,
      });
      return result;
    },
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
