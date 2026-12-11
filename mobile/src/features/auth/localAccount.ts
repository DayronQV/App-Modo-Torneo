import { getLocalStorage } from '@/data/local';

/** SQLite side of the session policy. Kept apart so the manager stays free of Expo modules. */

/** True when a snapshot was downloaded successfully for this account (`generado_en` is set). */
export async function hasDownload(userId: string): Promise<boolean> {
  const storage = await getLocalStorage();
  const tournaments = await storage.openAccount(userId).listTournaments();
  return tournaments.some((tournament) => tournament.generado_en !== null);
}

/** Deletes the account's private rows and invalidates every repository handle opened for it. */
export async function purgeAccount(userId: string): Promise<void> {
  const storage = await getLocalStorage();
  await storage.openAccount(userId).clearAccount();
}

/** Blocks repository handles without deleting the downloaded copy. */
export async function releaseAccount(): Promise<void> {
  const storage = await getLocalStorage();
  storage.deactivateAccount();
}
