/**
 * Date labels in the tournament time zone (America/Guayaquil).
 *
 * The API always sends `zona_horaria: "America/Guayaquil"` and Ecuador's mainland has used a
 * fixed UTC-5 offset (no daylight saving) for decades. Plain arithmetic is therefore enough and
 * avoids `Intl` time zone support, which is not guaranteed on Hermes/Android.
 */
const GUAYAQUIL_OFFSET_MS = -5 * 60 * 60 * 1000;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export const UNKNOWN_KICKOFF_LABEL = 'Fecha por confirmar';
export const UNKNOWN_UPDATE_LABEL = 'Sin fecha de actualización';

type LocalParts = { year: number; month: number; day: number; weekday: number; time: string };

function toGuayaquil(iso: string | null | undefined): LocalParts | null {
  if (typeof iso !== 'string') return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const shifted = new Date(ms + GUAYAQUIL_OFFSET_MS);
  if (Number.isNaN(shifted.getTime())) return null;
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    time: `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`,
  };
}

/** "10 dic 2026, 15:40", or null when the value is missing or not a valid instant. */
export function formatTimestamp(iso: string | null | undefined): string | null {
  const parts = toGuayaquil(iso);
  return parts ? `${parts.day} ${MONTHS[parts.month]} ${parts.year}, ${parts.time}` : null;
}

/** "Última actualización" text with a safe fallback. */
export function lastUpdateLabel(iso: string | null | undefined): string {
  return formatTimestamp(iso) ?? UNKNOWN_UPDATE_LABEL;
}

/** "Jue 10 dic · 16:00" (weekday optional); falls back to a neutral label. */
export function formatKickoff(iso: string | null | undefined, options: { weekday?: boolean } = {}): string {
  const parts = toGuayaquil(iso);
  if (!parts) return UNKNOWN_KICKOFF_LABEL;
  const day = `${parts.day} ${MONTHS[parts.month]}`;
  return `${options.weekday ? `${WEEKDAYS[parts.weekday]} ` : ''}${day} · ${parts.time}`;
}
