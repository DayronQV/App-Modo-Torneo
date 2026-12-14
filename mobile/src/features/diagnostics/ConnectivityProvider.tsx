import * as Network from 'expo-network';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import {
  createConnectivityMonitor,
  type ConnectivityState,
  type NetworkSnapshot,
} from './connectivity';
import { classifyApiError, type ClassifiedApiError } from './errorPolicy';
import { diagnosticLogger } from './logger';

type ConnectivityContextValue = {
  state: ConnectivityState;
  reportSuccess: (action: string, durationMs?: number) => void;
  reportFailure: (action: string, error: unknown, durationMs?: number) => Promise<ClassifiedApiError>;
  refreshNetworkState: () => Promise<boolean | null>;
  classifyError: (error: unknown) => ClassifiedApiError;
};

const ConnectivityContext = createContext<ConnectivityContextValue | null>(null);

async function readNativeNetworkState(): Promise<NetworkSnapshot> {
  const result = await Network.getNetworkStateAsync();
  return {
    isConnected: result.isConnected ?? null,
    isInternetReachable: result.isInternetReachable ?? null,
  };
}

export function ConnectivityProvider({ children }: { children: ReactNode }) {
  const monitor = useRef(
    createConnectivityMonitor({
      logger: diagnosticLogger,
      readNetworkState: readNativeNetworkState,
    }),
  ).current;

  const [state, setState] = useState<ConnectivityState>(() => monitor.getState());

  useEffect(() => monitor.subscribe(() => setState(monitor.getState())), [monitor]);

  useEffect(() => {
    let active = true;
    void readNativeNetworkState()
      .then((snapshot) => {
        if (active) monitor.applyNetworkSnapshot(snapshot);
      })
      .catch(() => {});

    const subscription = Network.addNetworkStateListener((event) => {
      if (!active) return;
      monitor.applyNetworkSnapshot({
        isConnected: event.isConnected ?? null,
        isInternetReachable: event.isInternetReachable ?? null,
      });
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [monitor]);

  const reportSuccess = useCallback(
    (action: string, durationMs?: number) => monitor.reportSuccess(action, durationMs),
    [monitor],
  );

  const reportFailure = useCallback(
    (action: string, error: unknown, durationMs?: number) => monitor.reportFailure(action, error, durationMs),
    [monitor],
  );

  const refreshNetworkState = useCallback(() => monitor.refreshNetworkState(), [monitor]);

  const classifyError = useCallback(
    (error: unknown) => classifyApiError(error, { deviceOnline: state.deviceOnline }),
    [state.deviceOnline],
  );

  const value = useMemo<ConnectivityContextValue>(
    () => ({ state, reportSuccess, reportFailure, refreshNetworkState, classifyError }),
    [state, reportSuccess, reportFailure, refreshNetworkState, classifyError],
  );

  return <ConnectivityContext.Provider value={value}>{children}</ConnectivityContext.Provider>;
}

export function useConnectivity(): ConnectivityContextValue {
  const value = useContext(ConnectivityContext);
  if (!value) throw new Error('useConnectivity must be used inside ConnectivityProvider');
  return value;
}
