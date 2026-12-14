export type DiagnosticEventType =
  | 'connectivity'
  | 'http'
  | 'sync'
  | 'local-read'
  | 'local-write'
  | 'recovery'
  | 'session';

export type DiagnosticOutcome = 'ok' | 'error' | 'offline' | 'online' | 'cancelled' | 'stale';

export type DiagnosticEventInput = {
  type: DiagnosticEventType;
  action: string;
  outcome: DiagnosticOutcome;
  code?: string;
  status?: number;
  durationMs?: number;
  detail?: string;
};

export type DiagnosticEvent = DiagnosticEventInput & {
  id: number;
  timestamp: string;
};

const SENSITIVE_ASSIGNMENT = /\b(token|authorization|bearer|password|contrasena|secret|api[_-]?key)\s*[:=]\s*([^\s,;]+)/gi;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const MAX_DETAIL_LENGTH = 180;

/**
 * Removes tokens, passwords, secrets and email addresses from diagnostic messages so no
 * sensitive value is ever stored or printed to console logs.
 */
export function sanitizeDiagnosticText(input: string | undefined): string | undefined {
  if (!input) return undefined;
  const cleaned = input
    .replace(BEARER_PATTERN, 'Bearer [redacted]')
    .replace(SENSITIVE_ASSIGNMENT, '$1=[redacted]')
    .replace(EMAIL_PATTERN, '[correo-oculto]')
    .trim();
  if (!cleaned) return undefined;
  return cleaned.length > MAX_DETAIL_LENGTH ? `${cleaned.slice(0, MAX_DETAIL_LENGTH - 1)}…` : cleaned;
}

export function createDiagnosticLogger(options: {
  maxEntries?: number;
  now?: () => Date;
  sink?: (event: DiagnosticEvent) => void;
} = {}) {
  const maxEntries = options.maxEntries ?? 100;
  const now = options.now ?? (() => new Date());
  let nextId = 1;
  let entries: DiagnosticEvent[] = [];
  const listeners = new Set<() => void>();

  function emit() {
    for (const listener of listeners) listener();
  }

  function record(input: DiagnosticEventInput): DiagnosticEvent {
    const event: DiagnosticEvent = {
      id: nextId++,
      timestamp: now().toISOString(),
      type: input.type,
      action: input.action,
      outcome: input.outcome,
      code: sanitizeDiagnosticText(input.code),
      status: typeof input.status === 'number' ? input.status : undefined,
      durationMs: typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
        ? Math.max(0, Math.round(input.durationMs))
        : undefined,
      detail: sanitizeDiagnosticText(input.detail),
    };
    entries = [event, ...entries].slice(0, maxEntries);
    options.sink?.(event);
    emit();
    return event;
  }

  function list(): readonly DiagnosticEvent[] {
    return entries;
  }

  function clear(): void {
    entries = [];
    emit();
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return { record, list, clear, subscribe };
}

export type DiagnosticLogger = ReturnType<typeof createDiagnosticLogger>;

/** Shared app-wide diagnostic logger (safe for both runtime and tests). */
export const diagnosticLogger = createDiagnosticLogger({
  sink: (event) => {
    const summary = `[ModoTorneo][${event.type}] ${event.action} -> ${event.outcome}`
      + (event.status !== undefined ? ` (${event.status})` : '')
      + (event.code ? ` [${event.code}]` : '')
      + (event.durationMs !== undefined ? ` ${event.durationMs}ms` : '');
    if (event.outcome === 'error' || event.outcome === 'offline') {
      console.warn(summary);
    } else {
      console.info(summary);
    }
  },
});
