import { openDatabaseAsync } from 'expo-sqlite';

import { createLocalStorage, type LocalStorage } from './repository.ts';

let storage: Promise<LocalStorage> | undefined;

export function getLocalStorage(): Promise<LocalStorage> {
  if (!storage) {
    storage = openDatabaseAsync('modo-torneo.db')
      .then(async (db) => {
        try {
          return await createLocalStorage(db);
        } catch (error) {
          await db.closeAsync();
          throw error;
        }
      })
      .catch((error: unknown) => {
        storage = undefined;
        throw error;
      });
  }
  return storage;
}

export type { AccountRepository } from './repository.ts';
export type { CachedTournament, Match, Round, SaveSnapshotResult, Snapshot, Standing, Team, Tournament } from './models.ts';
