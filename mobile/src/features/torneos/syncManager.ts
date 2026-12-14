import { accountIdSchema, type SaveSnapshotResult, type Snapshot, type Tournament } from '../../data/local/models.ts';
import type { AccountRepository } from '../../data/local/repository.ts';
import { ApiError, isApiError } from '../../data/remote/errors.ts';
import { classifyValidationError } from '../auth/offlinePolicy.ts';
import type { SessionValidationResult } from '../auth/sessionManager.ts';

export type CatalogResponse = { torneos: Tournament[] };

export type ActiveSyncSession = {
  userId: string;
  token: string;
};

export type SyncRepository = Pick<
  AccountRepository,
  'saveCatalog' | 'saveSnapshot' | 'invalidateTournament' | 'listTournaments' | 'getTournament'
>;

export type SyncManagerDeps = {
  fetchCatalog(token: string, signal: AbortSignal): Promise<CatalogResponse>;
  fetchSnapshot(tournamentId: string, token: string, signal: AbortSignal): Promise<Snapshot>;
  validateSession(signal: AbortSignal): Promise<SessionValidationResult>;
  getRepository(userId: string): Promise<SyncRepository>;
  onSessionInvalid?(error: unknown): Promise<void>;
  onDataChanged?(): void;
  /** Called after a snapshot was stored; use it for best-effort work such as warming the crest cache. */
  onSnapshotSaved?(snapshot: Snapshot): void;
};

export type SnapshotSyncResult =
  | { status: 'ok'; outcome: SaveSnapshotResult; tournamentId: string; revision: number; generadoEn: string }
  | { status: 'not-found'; tournamentId: string; error: ApiError }
  | { status: 'session-invalid'; error?: unknown }
  | { status: 'cancelled' }
  | { status: 'error'; error: unknown };

export type CatalogSyncResult =
  | { status: 'ok'; tournaments: Tournament[]; snapshot?: SnapshotSyncResult }
  | { status: 'session-invalid'; error?: unknown }
  | { status: 'cancelled' }
  | { status: 'error'; error: unknown };

export type SyncActivityState = {
  syncingCatalog: boolean;
  syncingTournaments: ReadonlySet<string>;
};

function isStaleError(error: unknown): boolean {
  return error instanceof Error && error.name === 'StaleAccountError';
}

function isCancelledError(error: unknown): boolean {
  return isApiError(error) && error.kind === 'cancelled';
}

function isTournamentNotFoundError(error: unknown): error is ApiError {
  return isApiError(error) && error.kind === 'http' && error.status === 404 && error.codigo === 'TORNEO_NO_ENCONTRADO';
}

function normalizeId(raw: string): string | null {
  const parsed = accountIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Coordinates HTTP downloads (`GET /torneos` and `GET /torneos/{id}/snapshot`) with the SQLite
 * repository. Enforces at most one in-flight download per account/tournament and runs snapshot downloads one at a time, validates session
 * on manual refresh, preserves cached snapshots on failure, invalidates revoked tournaments and
 * discards late responses when the session changes or closes.
 */
export function createTournamentSyncManager(deps: SyncManagerDeps) {
  let epoch = 0;
  let active: { userId: string; token: string } | null = null;
  let controller = new AbortController();

  const inFlightCatalog = new Map<string, Promise<CatalogSyncResult>>();
  const inFlightSnapshots = new Map<string, Promise<SnapshotSyncResult>>();
  const activeTournamentIds = new Set<string>();
  // Snapshot downloads run one at a time: parsing and saving several large snapshots together only
  // makes every one of them (and every local read behind them) slower.
  let snapshotQueueTail: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function emit() {
    for (const listener of listeners) listener();
  }

  function getState(): SyncActivityState {
    return {
      syncingCatalog: active !== null && inFlightCatalog.has(active.userId),
      syncingTournaments: new Set(activeTournamentIds),
    };
  }

  function setActiveSession(next: ActiveSyncSession | null): void {
    const normalized = next ? { userId: next.userId.toLowerCase(), token: next.token } : null;
    if (active?.userId === normalized?.userId && active?.token === normalized?.token) return;
    epoch += 1;
    controller.abort();
    controller = new AbortController();
    active = normalized;
    inFlightCatalog.clear();
    inFlightSnapshots.clear();
    activeTournamentIds.clear();
    snapshotQueueTail = Promise.resolve();
    emit();
  }

  function isCurrent(expectedEpoch: number, expectedUserId: string): boolean {
    return epoch === expectedEpoch && active?.userId === expectedUserId;
  }

  async function syncTournament(
    rawTournamentId: string,
    options: { validateSession?: boolean } = {},
  ): Promise<SnapshotSyncResult> {
    const session = active;
    if (!session) return { status: 'cancelled' };

    const tournamentId = normalizeId(rawTournamentId);
    if (!tournamentId) {
      return {
        status: 'error',
        error: new ApiError('invalid-response', { mensaje: 'El identificador del torneo no es válido.' }),
      };
    }

    const key = `${session.userId}:${tournamentId}`;
    const existing = inFlightSnapshots.get(key);
    if (existing) return existing;

    const expectedEpoch = epoch;
    const { userId, token } = session;
    const { signal } = controller;
    const shouldValidate = options.validateSession ?? true;

    const turn = snapshotQueueTail;
    const task = (async (): Promise<SnapshotSyncResult> => {
      await turn;
      if (!isCurrent(expectedEpoch, userId)) return { status: 'cancelled' };
      let repository: SyncRepository;
      try {
        repository = await deps.getRepository(userId);
      } catch (error) {
        return isStaleError(error) || !isCurrent(expectedEpoch, userId)
          ? { status: 'cancelled' }
          : { status: 'error', error };
      }
      if (!isCurrent(expectedEpoch, userId)) return { status: 'cancelled' };

      if (shouldValidate) {
        const validation = await deps.validateSession(signal);
        if (!isCurrent(expectedEpoch, userId) || validation.status === 'stale') {
          return { status: 'cancelled' };
        }
        if (validation.status === 'invalid') {
          return { status: 'session-invalid', error: validation.error };
        }
        if (validation.status === 'unreachable') {
          return { status: 'error', error: validation.error };
        }
      }

      try {
        const snapshot = await deps.fetchSnapshot(tournamentId, token, signal);
        if (!isCurrent(expectedEpoch, userId)) return { status: 'cancelled' };
        if (snapshot.torneo.id.toLowerCase() !== tournamentId) {
          throw new ApiError('invalid-response', {
            mensaje: 'El servidor devolvió un torneo distinto al solicitado.',
          });
        }
        const outcome = await repository.saveSnapshot(snapshot);
        if (!isCurrent(expectedEpoch, userId)) return { status: 'cancelled' };
        if (outcome === 'saved') {
          deps.onDataChanged?.();
          try {
            deps.onSnapshotSaved?.(snapshot);
          } catch {
            // Best-effort hook: it must never turn a stored snapshot into a failed sync.
          }
        }
        return {
          status: 'ok',
          outcome,
          tournamentId,
          revision: snapshot.torneo.revision,
          generadoEn: snapshot.generado_en,
        };
      } catch (error) {
        if (!isCurrent(expectedEpoch, userId) || isStaleError(error) || isCancelledError(error)) {
          return { status: 'cancelled' };
        }
        if (classifyValidationError(error) === 'invalid') {
          await deps.onSessionInvalid?.(error);
          return { status: 'session-invalid', error };
        }
        if (isTournamentNotFoundError(error)) {
          try {
            await repository.invalidateTournament(tournamentId);
            if (isCurrent(expectedEpoch, userId)) deps.onDataChanged?.();
          } catch (invalidationError) {
            if (isStaleError(invalidationError)) return { status: 'cancelled' };
          }
          return { status: 'not-found', tournamentId, error };
        }
        return { status: 'error', error };
      }
    })();

    snapshotQueueTail = task.then(() => undefined, () => undefined);
    inFlightSnapshots.set(key, task);
    activeTournamentIds.add(tournamentId);
    emit();
    return task.finally(() => {
      if (inFlightSnapshots.get(key) === task) {
        inFlightSnapshots.delete(key);
        activeTournamentIds.delete(tournamentId);
        emit();
      }
    });
  }

  async function syncCatalog(
    options: { validateSession?: boolean; autoDownloadSingle?: boolean; refreshFeatured?: boolean } = {},
  ): Promise<CatalogSyncResult> {
    const session = active;
    if (!session) return { status: 'cancelled' };

    const key = session.userId;
    const existing = inFlightCatalog.get(key);
    if (existing) return existing;

    const expectedEpoch = epoch;
    const { userId, token } = session;
    const { signal } = controller;
    const shouldValidate = options.validateSession ?? false;

    const task = (async (): Promise<CatalogSyncResult> => {
      let repository: SyncRepository;
      try {
        repository = await deps.getRepository(userId);
      } catch (error) {
        return isStaleError(error) || !isCurrent(expectedEpoch, userId)
          ? { status: 'cancelled' }
          : { status: 'error', error };
      }
      if (!isCurrent(expectedEpoch, userId)) return { status: 'cancelled' };

      if (shouldValidate) {
        const validation = await deps.validateSession(signal);
        if (!isCurrent(expectedEpoch, userId) || validation.status === 'stale') {
          return { status: 'cancelled' };
        }
        if (validation.status === 'invalid') {
          return { status: 'session-invalid', error: validation.error };
        }
        if (validation.status === 'unreachable') {
          return { status: 'error', error: validation.error };
        }
      }

      try {
        const catalog = await deps.fetchCatalog(token, signal);
        if (!isCurrent(expectedEpoch, userId)) return { status: 'cancelled' };
        await repository.saveCatalog(catalog);
        if (!isCurrent(expectedEpoch, userId)) return { status: 'cancelled' };
        deps.onDataChanged?.();

        let targetId: string | null = null;
        if (options.autoDownloadSingle && catalog.torneos.length === 1) {
          targetId = catalog.torneos[0].id;
        } else if (options.refreshFeatured) {
          const cached = await repository.listTournaments();
          const downloaded = cached
            .filter((item) => item.generado_en !== null)
            .sort((a, b) => Date.parse(b.generado_en ?? '') - Date.parse(a.generado_en ?? ''));
          targetId = downloaded[0]?.id ?? (catalog.torneos.length === 1 ? catalog.torneos[0].id : null);
        }

        if (targetId && isCurrent(expectedEpoch, userId)) {
          const snapshot = await syncTournament(targetId, { validateSession: false });
          if (snapshot.status === 'session-invalid') {
            return { status: 'session-invalid', error: snapshot.error };
          }
          if (snapshot.status === 'cancelled') {
            return { status: 'cancelled' };
          }
          return { status: 'ok', tournaments: catalog.torneos, snapshot };
        }

        return { status: 'ok', tournaments: catalog.torneos };
      } catch (error) {
        if (!isCurrent(expectedEpoch, userId) || isStaleError(error) || isCancelledError(error)) {
          return { status: 'cancelled' };
        }
        if (classifyValidationError(error) === 'invalid') {
          await deps.onSessionInvalid?.(error);
          return { status: 'session-invalid', error };
        }
        return { status: 'error', error };
      }
    })();

    inFlightCatalog.set(key, task);
    emit();
    return task.finally(() => {
      if (inFlightCatalog.get(key) === task) {
        inFlightCatalog.delete(key);
        emit();
      }
    });
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    setActiveSession,
    syncCatalog,
    syncTournament,
    getState,
    subscribe,
  };
}

export type TournamentSyncManager = ReturnType<typeof createTournamentSyncManager>;
