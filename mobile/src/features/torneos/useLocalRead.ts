import { useCallback, useEffect, useState } from 'react';

import { getLocalStorage } from '@/data/local';
import { useSession } from '@/features/auth';
import { createAccountReader, type ReadRepository, type ReadResult } from './reader';

const readAccount = createAccountReader(async (userId) => (await getLocalStorage()).openAccount(userId));

export type LocalReadState<T> = { kind: 'loading' } | ReadResult<T>;

/** Reads from the account's SQLite copy. Never touches the network. Re-runs when `deps` change. */
export function useLocalRead<T>(
  loader: (repository: ReadRepository) => Promise<T>,
  deps: readonly unknown[],
): { state: LocalReadState<T>; reload: () => void } {
  const { session } = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<LocalReadState<T>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setState({ kind: 'loading' });
    readAccount(userId, loader).then((result) => {
      if (!cancelled) setState(result);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, attempt, ...deps]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, reload };
}
