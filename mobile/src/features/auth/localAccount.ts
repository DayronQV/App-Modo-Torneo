import { getLocalStorage, type AccountRepository } from '@/data/local';

/** SQLite side of the session policy. Kept apart so the manager stays free of Expo modules. */

let activeAccountId: string | null = null;
let activeRepository: AccountRepository | null = null;

/**
 * Returns the active session's repository handle, opening it once per account session.
 * Keeping the same handle prevents reads from invalidating concurrent downloads of the same
 * session, while releaseAccount/purgeAccount invalidate it on expiry, sign-out or switch.
 */
export async function getAccountRepository(userId: string): Promise<AccountRepository> {
  const normalized = userId.toLowerCase();
  if (activeRepository && activeAccountId === normalized) {
    return activeRepository;
  }
  const storage = await getLocalStorage();
  const repository = storage.openAccount(normalized);
  activeAccountId = normalized;
  activeRepository = repository;
  return repository;
}

/** True when a snapshot was downloaded successfully for this account (`generado_en` is set). */
export async function hasDownload(userId: string): Promise<boolean> {
  const repository = await getAccountRepository(userId);
  const tournaments = await repository.listTournaments();
  return tournaments.some((tournament) => tournament.generado_en !== null);
}

/** Deletes the account's private rows and invalidates every repository handle opened for it. */
export async function purgeAccount(userId: string): Promise<void> {
  const normalized = userId.toLowerCase();
  const repository = activeRepository && activeAccountId === normalized
    ? activeRepository
    : (await getLocalStorage()).openAccount(normalized);
  activeAccountId = null;
  activeRepository = null;
  await repository.clearAccount();
}

/** Blocks repository handles without deleting the downloaded copy. */
export async function releaseAccount(): Promise<void> {
  activeAccountId = null;
  activeRepository = null;
  const storage = await getLocalStorage();
  storage.deactivateAccount();
}
