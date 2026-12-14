import type { Snapshot } from '../../data/local/models.ts';

export type CrestPrefetch = (urls: string[]) => Promise<unknown>;

/** Distinct crest URLs of a snapshot, in team order. */
export function crestUrls(snapshot: Pick<Snapshot, 'equipos'>): string[] {
  return [...new Set(snapshot.equipos.flatMap((team) => (team.escudo_url ? [team.escudo_url] : [])))];
}

/**
 * Warms the disk cache with the snapshot crests. Best effort: it never throws and the caller
 * does not wait for it, so a slow or failed download cannot affect the sync.
 */
export function prefetchCrests(snapshot: Pick<Snapshot, 'equipos'>, prefetch: CrestPrefetch): void {
  const urls = crestUrls(snapshot);
  if (urls.length === 0) return;
  try {
    Promise.resolve(prefetch(urls)).catch(() => undefined);
  } catch {
    // Crests are optional; the generic badge covers any failure.
  }
}

/** URL to try for a team badge, or null when the generic shield must be shown. */
export function crestToShow(crestUrl: string | null | undefined, failed: boolean): string | null {
  return crestUrl && !failed ? crestUrl : null;
}
