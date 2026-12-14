import { z } from 'zod';

export const accountIdSchema = z.uuid().transform((value) => value.toLowerCase());
const positive = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const nonnegative = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const goals = z.number().int().min(0).max(99);
const utc = z.iso.datetime({ offset: true }).refine((value) => /(Z|\+00:00)$/.test(value));

export const tournamentSchema = z.object({
  id: accountIdSchema,
  nombre: z.string(),
  zona_horaria: z.literal('America/Guayaquil'),
  revision: positive,
});
const teamSchema = z.object({
  id: accountIdSchema,
  nombre: z.string(),
  codigo: z.string().regex(/^[A-Z0-9]+$/),
  // Optional and nullable: older servers omit it. Anything that is not an https URL is treated as no crest.
  escudo_url: z.string().nullish().transform((value) => (value && /^https:\/\//.test(value) ? value : null)),
});
export const matchSchema = z.object({
  id: accountIdSchema,
  torneo_id: accountIdSchema,
  equipo_local_id: accountIdSchema,
  equipo_visitante_id: accountIdSchema,
  jornada: positive,
  inicio_en: utc,
  actualizado_en: utc,
  estado: z.enum(['programado', 'finalizado']),
  goles_local: goals.nullable(),
  goles_visitante: goals.nullable(),
  version: positive,
}).refine((match) => match.equipo_local_id !== match.equipo_visitante_id)
  .refine((match) => match.estado === 'programado'
    ? match.goles_local === null && match.goles_visitante === null
    : match.goles_local !== null && match.goles_visitante !== null);
export const roundSchema = z.object({ numero: positive, partidos: z.array(matchSchema) });
export const standingSchema = z.object({
  posicion: positive,
  equipo_id: accountIdSchema,
  pj: nonnegative,
  pg: nonnegative,
  pe: nonnegative,
  pp: nonnegative,
  gf: nonnegative,
  gc: nonnegative,
  dg: z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  puntos: nonnegative,
}).refine((row) => row.pj === row.pg + row.pe + row.pp
  && row.dg === row.gf - row.gc && row.puntos === 3 * row.pg + row.pe);

function unique<T>(items: T[]): boolean {
  return new Set(items).size === items.length;
}

export const catalogSchema = z.object({ torneos: z.array(tournamentSchema) })
  .refine((catalog) => unique(catalog.torneos.map((tournament) => tournament.id)));

export const snapshotSchema = z.object({
  torneo: tournamentSchema,
  equipos: z.array(teamSchema),
  jornadas: z.array(roundSchema),
  tabla: z.array(standingSchema),
  generado_en: utc,
}).superRefine((snapshot, context) => {
  const teamIds = snapshot.equipos.map((team) => team.id);
  const matches = snapshot.jornadas.flatMap((round) => round.partidos);
  const valid = unique(teamIds)
    && unique(snapshot.equipos.map((team) => team.codigo))
    && unique(snapshot.jornadas.map((round) => round.numero))
    && unique(matches.map((match) => match.id))
    && unique(snapshot.tabla.map((row) => row.equipo_id))
    && snapshot.tabla.length === teamIds.length
    && snapshot.tabla.every((row, index) => row.posicion === index + 1 && teamIds.includes(row.equipo_id))
    && snapshot.jornadas.every((round) => round.partidos.every((match) =>
      match.torneo_id === snapshot.torneo.id && match.jornada === round.numero
      && teamIds.includes(match.equipo_local_id) && teamIds.includes(match.equipo_visitante_id)));
  if (!valid) {
    context.addIssue({ code: 'custom', message: 'El snapshot contiene referencias o identificadores inconsistentes.' });
  }
});

export type Tournament = z.infer<typeof tournamentSchema>;
export type Team = z.infer<typeof teamSchema>;
export type Match = z.infer<typeof matchSchema>;
export type Round = z.infer<typeof roundSchema>;
export type Standing = z.infer<typeof standingSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type CachedTournament = Tournament & { generado_en: string | null };
export type SaveSnapshotResult = 'saved' | 'older-revision' | 'older-timestamp';
