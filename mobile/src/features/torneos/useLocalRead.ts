import { useCallback, useEffect, useRef, useState } from 'react';

import { useSession } from '@/features/auth';
import { getAccountRepository } from '@/features/auth/localAccount';
import { diagnosticLogger } from '@/features/diagnostics';
import { getLocalDataVersion, subscribeLocalDataChanged } from './localEvents';
import { createAccountReader, type ReadRepository, type ReadResult } from './reader';

const readAccount = createAccountReader(getAccountRepository);

export type LocalReadState<T> = { kind: 'loading' } | ReadResult<T>;

/**
 * Reads from the account's SQLite copy. Never touches the network.
 * Re-runs when `deps` change or when local SQLite data is updated after a sync.
 */
export function useLocalRead<T>(
  loader: (repository: ReadRepository) => Promise<T>,
  deps: readonly unknown[],
): { state: LocalReadState<T>; reload: () => void } {
  const { session } = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<LocalReadState<T>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [dataVersion, setDataVersion] = useState(getLocalDataVersion);
  const lastScope = useRef<{ userId: string | undefined; deps: readonly unknown[] }>({ userId: undefined, deps: [] });

  useEffect(() => subscribeLocalDataChanged(() => setDataVersion(getLocalDataVersion())), []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const sameScope =
      lastScope.current.userId === userId
      && lastScope.current.deps.length === deps.length
      && lastScope.current.deps.every((value, index) => Object.is(value, deps[index]));
    lastScope.current = { userId, deps };

    // Only show a full-screen spinner when changing user or route parameters;
    // background reloads after a sync keep the current view visible.
    if (!sameScope) {
      setState({ kind: 'loading' });
    }
    const started = Date.now();
    readAccount(userId, loader).then((result) => {
      if (cancelled) return;
      diagnosticLogger.record({
        type: 'local-read',
        action: 'sqlite-query',
        outcome: result.kind,
        durationMs: Date.now() - started,
      });
      setState(result);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, attempt, dataVersion, ...deps]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, reload };
}
