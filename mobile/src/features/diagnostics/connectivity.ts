import { classifyApiError, type ClassifiedApiError } from './errorPolicy.ts';
import type { DiagnosticLogger } from './logger.ts';

export type NetworkSnapshot = {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
};

export type ServiceAvailability =
  | 'unknown'
  | 'ok'
  | 'no-internet'
  | 'server-unavailable'
  | 'invalid-response';

export type ConnectivityState = {
  /** Native connectivity state: false when airplane mode / no Wi-Fi & mobile data. */
  deviceOnline: boolean | null;
  /** Combined state distinguishing Sin Internet vs Servidor no disponible vs Respuesta inesperada. */
  serviceState: ServiceAvailability;
  lastErrorTitle: string | null;
  lastErrorMessage: string | null;
  lastErrorCode: string | null;
  lastUpdatedAt: string | null;
};

export function resolveDeviceOnline(snapshot: NetworkSnapshot): boolean | null {
  if (snapshot.isConnected === false || snapshot.isInternetReachable === false) {
    return false;
  }
  if (snapshot.isConnected === true) {
    return true;
  }
  return null;
}

/**
 * Tracks device connectivity separately from backend reachability and records failure/recovery
 * events in the diagnostic logger.
 */
export function createConnectivityMonitor(options: {
  logger?: DiagnosticLogger;
  now?: () => Date;
  readNetworkState?: () => Promise<NetworkSnapshot>;
} = {}) {
  const now = options.now ?? (() => new Date());
  const listeners = new Set<() => void>();

  let state: ConnectivityState = {
    deviceOnline: null,
    serviceState: 'unknown',
    lastErrorTitle: null,
    lastErrorMessage: null,
    lastErrorCode: null,
    lastUpdatedAt: null,
  };

  function emit() {
    for (const listener of listeners) listener();
  }

  function update(next: Partial<ConnectivityState>) {
    state = { ...state, ...next, lastUpdatedAt: now().toISOString() };
    emit();
  }

  function applyNetworkSnapshot(snapshot: NetworkSnapshot): boolean | null {
    const nextOnline = resolveDeviceOnline(snapshot);
    const previousOnline = state.deviceOnline;

    if (nextOnline === false) {
      if (previousOnline !== false) {
        options.logger?.record({
          type: 'connectivity',
          action: 'network-state',
          outcome: 'offline',
          code: 'SIN_INTERNET',
          detail: 'El dispositivo perdió conectividad de red.',
        });
      }
      update({
        deviceOnline: false,
        serviceState: 'no-internet',
        lastErrorTitle: 'Sin Internet',
        lastErrorMessage: 'No hay conexión a Internet. Estás consultando datos guardados.',
        lastErrorCode: 'SIN_INTERNET',
      });
    } else if (nextOnline === true) {
      const recoveredFromOffline = previousOnline === false || state.serviceState === 'no-internet';
      if (recoveredFromOffline) {
        options.logger?.record({
          type: 'connectivity',
          action: 'network-state',
          outcome: 'online',
          detail: 'Conectividad del dispositivo restablecida.',
        });
      }
      update({
        deviceOnline: true,
        ...(state.serviceState === 'no-internet'
          ? {
              serviceState: 'unknown',
              lastErrorTitle: null,
              lastErrorMessage: null,
              lastErrorCode: null,
            }
          : {}),
      });
    }
    return nextOnline;
  }

  /** Refreshes the native network state on demand (e.g. right after a network error). */
  async function refreshNetworkState(): Promise<boolean | null> {
    if (!options.readNetworkState) return state.deviceOnline;
    try {
      const snapshot = await options.readNetworkState();
      return applyNetworkSnapshot(snapshot);
    } catch {
      return state.deviceOnline;
    }
  }

  /** Reports a successful server communication and logs recovery if recovering from an outage. */
  function reportSuccess(action: string, durationMs?: number): void {
    const previous = state.serviceState;
    const recovered =
      previous === 'no-internet' || previous === 'server-unavailable' || previous === 'invalid-response';
    if (recovered) {
      options.logger?.record({
        type: 'recovery',
        action,
        outcome: 'ok',
        durationMs,
        detail: `Comunicación recuperada tras ${previous}.`,
      });
    } else {
      options.logger?.record({
        type: 'http',
        action,
        outcome: 'ok',
        durationMs,
      });
    }
    update({
      deviceOnline: state.deviceOnline === false ? true : state.deviceOnline,
      serviceState: 'ok',
      lastErrorTitle: null,
      lastErrorMessage: null,
      lastErrorCode: null,
    });
  }

  /**
   * Classifies an API failure using fresh device connectivity when needed, updates visible
   * availability state for outages (never treating 4xx business errors as backend outages),
   * and logs the diagnostic event.
   */
  async function reportFailure(
    action: string,
    error: unknown,
    durationMs?: number,
  ): Promise<ClassifiedApiError> {
    let deviceOnline = state.deviceOnline;
    const initial = classifyApiError(error, { deviceOnline });
    // Re-read OS network state on network failures to accurately distinguish P03 vs P09.
    if ((initial.category === 'no-internet' || initial.category === 'server-unavailable') && options.readNetworkState) {
      deviceOnline = await refreshNetworkState();
    }
    const classified = classifyApiError(error, { deviceOnline });

    if (classified.category === 'cancelled') {
      options.logger?.record({
        type: 'http',
        action,
        outcome: 'cancelled',
        durationMs,
      });
      return classified;
    }

    options.logger?.record({
      type: 'http',
      action,
      outcome: 'error',
      status: classified.status,
      code: classified.code,
      durationMs,
      detail: classified.title,
    });

    if (
      classified.category === 'no-internet'
      || classified.category === 'server-unavailable'
      || classified.category === 'invalid-response'
    ) {
      update({
        serviceState: classified.category,
        lastErrorTitle: classified.title,
        lastErrorMessage: classified.message,
        lastErrorCode: classified.code ?? null,
      });
    } else if (classified.status !== undefined && classified.status >= 400 && classified.status < 500) {
      // A 4xx business error proves FastAPI responded; recover from any previous outage notice.
      if (state.serviceState !== 'ok' && state.serviceState !== 'unknown') {
        options.logger?.record({
          type: 'recovery',
          action,
          outcome: 'ok',
          status: classified.status,
          detail: 'El servidor volvió a responder.',
        });
      }
      update({
        serviceState: 'ok',
        lastErrorTitle: null,
        lastErrorMessage: null,
        lastErrorCode: null,
      });
    }

    return classified;
  }

  function getState(): ConnectivityState {
    return state;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    getState,
    subscribe,
    applyNetworkSnapshot,
    refreshNetworkState,
    reportSuccess,
    reportFailure,
  };
}

export type ConnectivityMonitor = ReturnType<typeof createConnectivityMonitor>;
