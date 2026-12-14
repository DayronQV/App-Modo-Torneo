import type { SaveResultRequest, SaveResultResponse } from '../../data/remote/schemas.ts';
import type { ClassifiedApiError } from '../diagnostics/errorPolicy.ts';
import type { SnapshotSyncResult } from './syncManager.ts';

export const MIN_GOALS = 0;
export const MAX_GOALS = 99;

export type ScoreSide = 'home' | 'away';
export type ScoreFieldErrors = Partial<Record<ScoreSide, string>>;

/** Keeps a stepper value inside the allowed range; non-integers are rounded down. */
export function clampGoals(value: number): number {
  if (!Number.isFinite(value)) return MIN_GOALS;
  return Math.min(MAX_GOALS, Math.max(MIN_GOALS, Math.trunc(value)));
}

export function validateGoals(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return 'Los goles deben ser un número entero.';
  if (value < MIN_GOALS || value > MAX_GOALS) return `Los goles deben estar entre ${MIN_GOALS} y ${MAX_GOALS}.`;
  return null;
}

export function validateScore(values: { home: unknown; away: unknown }): ScoreFieldErrors {
  const errors: ScoreFieldErrors = {};
  const home = validateGoals(values.home);
  const away = validateGoals(values.away);
  if (home) errors.home = home;
  if (away) errors.away = away;
  return errors;
}

/** Maps contract field names (possibly nested, e.g. "body.goles_local") to the form sides. */
export function mapValidationDetails(detalles: readonly { campo: string; motivo: string }[]): ScoreFieldErrors {
  const errors: ScoreFieldErrors = {};
  for (const detail of detalles) {
    const name = detail.campo.split('.').pop();
    if (name === 'goles_local' && !errors.home) errors.home = detail.motivo;
    if (name === 'goles_visitante' && !errors.away) errors.away = detail.motivo;
  }
  return errors;
}

export type SubmitInput = { home: number; away: number; version: number };

export type SubmitOutcome =
  /** 200 with a valid body and the local snapshot refreshed. */
  | { status: 'confirmed'; response: SaveResultResponse }
  /** 200 with a valid body, but the local copy could not be refreshed. The server DID save it. */
  | { status: 'confirmed-refresh-pending'; response: SaveResultResponse }
  /** 409: the match changed. `refreshed` tells whether the local detail now shows the current result. */
  | { status: 'conflict'; refreshed: boolean; error: ClassifiedApiError }
  | { status: 'forbidden'; error: ClassifiedApiError }
  | { status: 'invalid-fields'; fields: ScoreFieldErrors; error: ClassifiedApiError }
  | { status: 'session-invalid'; error: ClassifiedApiError }
  /** Nothing confirmed (no Internet, backend down, timeout, 5xx, bad body, 404...). */
  | { status: 'not-confirmed'; error: ClassifiedApiError }
  | { status: 'invalid-input'; fields: ScoreFieldErrors }
  /** A request is already in flight. */
  | { status: 'busy' };

export type ResultSubmitterDeps = {
  saveResult(request: SaveResultRequest): Promise<SaveResultResponse>;
  /** Refreshes the tournament snapshot into SQLite (flow of issue #12). */
  refresh(): Promise<SnapshotSyncResult>;
  classify(error: unknown): Promise<ClassifiedApiError> | ClassifiedApiError;
};

/** True only when the snapshot is stored and is at least as new as the confirmed revision. */
export function isRefreshComplete(result: SnapshotSyncResult, confirmedRevision: number): boolean {
  return result.status === 'ok' && result.revision >= confirmedRevision;
}

/**
 * Sends a score to the server and decides what the user may be told. Only the server's answer
 * confirms a score; every failure leaves local data untouched (this module never writes to SQLite;
 * only the snapshot refresh does, and only after a confirmed save or a version conflict).
 */
export function createResultSubmitter(deps: ResultSubmitterDeps) {
  // Synchronous guard: a second tap in the same tick cannot slip through before React re-renders.
  let inFlight = false;
  // Version for which the server already answered 409; retrying it would only conflict again.
  let stale: { version: number; error: ClassifiedApiError } | null = null;

  async function refreshAfterConflict(
    error: ClassifiedApiError,
  ): Promise<Extract<SubmitOutcome, { status: 'conflict' }>> {
    let refreshed = false;
    try {
      refreshed = (await deps.refresh()).status === 'ok';
    } catch {
      refreshed = false;
    }
    return { status: 'conflict', refreshed, error };
  }

  async function run(input: SubmitInput): Promise<SubmitOutcome> {
    const fields = validateScore(input);
    if (fields.home || fields.away) return { status: 'invalid-input', fields };

    if (stale?.version === input.version) {
      // The previous refresh failed: try to get the current detail instead of resending.
      const outcome = await refreshAfterConflict(stale.error);
      if (outcome.refreshed) stale = null;
      return outcome;
    }

    let response: SaveResultResponse;
    try {
      response = await deps.saveResult({
        goles_local: input.home,
        goles_visitante: input.away,
        version_esperada: input.version,
      });
    } catch (error) {
      const classified = await deps.classify(error);
      if (classified.clearSession) return { status: 'session-invalid', error: classified };
      switch (classified.category) {
        case 'version-conflict': {
          const outcome = await refreshAfterConflict(classified);
          stale = outcome.refreshed ? null : { version: input.version, error: classified };
          return outcome;
        }
        case 'forbidden':
          return { status: 'forbidden', error: classified };
        case 'validation':
          return { status: 'invalid-fields', fields: mapValidationDetails(classified.detalles), error: classified };
        default:
          return { status: 'not-confirmed', error: classified };
      }
    }

    stale = null;
    let refreshed = false;
    try {
      refreshed = isRefreshComplete(await deps.refresh(), response.revision_torneo);
    } catch {
      refreshed = false;
    }
    return { status: refreshed ? 'confirmed' : 'confirmed-refresh-pending', response };
  }

  async function submit(input: SubmitInput): Promise<SubmitOutcome> {
    if (inFlight) return { status: 'busy' };
    inFlight = true;
    try {
      return await run(input);
    } finally {
      inFlight = false;
    }
  }

  return { submit, isSubmitting: () => inFlight };
}

export type ResultSubmitter = ReturnType<typeof createResultSubmitter>;

export type OutcomeMessage = { tone: 'ok' | 'warning' | 'error'; title: string; message: string };

/** User-facing copy (Spanish) for each outcome. `busy` and `invalid-input` have none. */
export function describeOutcome(outcome: SubmitOutcome): OutcomeMessage | null {
  switch (outcome.status) {
    case 'confirmed':
      return {
        tone: 'ok',
        title: 'Marcador confirmado',
        message: 'El servidor guardó el resultado y la tabla local ya está actualizada.',
      };
    case 'confirmed-refresh-pending':
      return {
        tone: 'warning',
        title: 'Marcador guardado en el servidor',
        message:
          'El servidor guardó el resultado, pero la tabla local sigue pendiente de actualización. Actualiza los datos cuando tengas conexión.',
      };
    case 'conflict':
      return {
        tone: 'warning',
        title: 'El partido cambió',
        message: outcome.refreshed
          ? 'Otro organizador registró un resultado. Revisa el marcador vigente antes de reintentar.'
          : 'El partido cambió en el servidor y no pudimos actualizar el detalle. Reintenta para actualizarlo antes de enviar.',
      };
    case 'forbidden':
      return {
        tone: 'error',
        title: 'Permiso denegado',
        message: 'Solo un organizador de este torneo puede registrar resultados. El resultado no se confirmó.',
      };
    case 'invalid-fields':
      return {
        tone: 'error',
        title: 'Revisa el marcador',
        message: 'El servidor rechazó el marcador. El resultado no se confirmó.',
      };
    case 'session-invalid':
      return {
        tone: 'error',
        title: 'Sesión no válida',
        message: 'Inicia sesión de nuevo. El resultado no se confirmó.',
      };
    case 'not-confirmed':
      return {
        tone: 'error',
        title: 'Resultado no confirmado',
        message: `${outcome.error.message} Se conserva el resultado anterior y la tabla local. Puedes reintentar.`,
      };
    case 'busy':
    case 'invalid-input':
      return null;
  }
}
