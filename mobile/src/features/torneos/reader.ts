import type { AccountRepository } from '../../data/local/repository.ts';

export type ReadResult<T> = { kind: 'ok'; value: T } | { kind: 'stale' } | { kind: 'error' };

export type ReadRepository = Pick<
  AccountRepository,
  'listTournaments' | 'getTournament' | 'getTeams' | 'getCalendar' | 'getNextMatch' | 'getMatch' | 'getStandings'
>;

/**
 * Runs read loaders against the account repository, one at a time.
 * `openAccount` invalidates the previous handle of the same account, so overlapping reads
 * (tab bar plus screen) must not interleave. A StaleAccountError means the account changed or
 * signed out: the result is discarded and never shown.
 */
export function createAccountReader(open: (userId: string) => Promise<ReadRepository>) {
  let tail: Promise<unknown> = Promise.resolve();

  return function read<T>(userId: string, loader: (repository: ReadRepository) => Promise<T>): Promise<ReadResult<T>> {
    const run = async (): Promise<ReadResult<T>> => {
      try {
        const repository = await open(userId);
        return { kind: 'ok', value: await loader(repository) };
      } catch (error) {
        return error instanceof Error && error.name === 'StaleAccountError' ? { kind: 'stale' } : { kind: 'error' };
      }
    };
    const result = tail.then(run);
    tail = result;
    return result;
  };
}
