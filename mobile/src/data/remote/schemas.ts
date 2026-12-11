import { z } from 'zod';

import { catalogSchema, matchSchema, roundSchema, snapshotSchema, standingSchema } from '../local/models.ts';

export { catalogSchema, snapshotSchema };

export const errorEnvelopeSchema = z.object({
  error: z.object({
    codigo: z.string().min(1),
    mensaje: z.string(),
    detalles: z.array(z.object({ campo: z.string(), motivo: z.string() })),
  }),
});

export const healthSchema = z.object({ status: z.literal('ok') });

const userSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  correo: z.string(),
  rol: z.enum(['participante', 'organizador']),
});
const utc = z.iso.datetime({ offset: true }).refine((value) => /(Z|\+00:00)$/.test(value));
const sessionSchema = z.object({ usuario: userSchema, expira_en: utc, acceso_offline_hasta: utc });

export const loginResponseSchema = z.object({
  token: z.string().min(1),
  tipo_token: z.literal('Bearer'),
  sesion: sessionSchema,
});
export const sessionResponseSchema = z.object({ sesion: sessionSchema });
export const calendarSchema = z.object({ jornadas: z.array(roundSchema) });
export const matchResponseSchema = z.object({ partido: matchSchema });
export const standingsSchema = z.object({ tabla: z.array(standingSchema) });
export const saveResultResponseSchema = z.object({
  partido: matchSchema,
  revision_torneo: z.number().int().min(1),
});

export type LoginResponse = z.infer<typeof loginResponseSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type SaveResultResponse = z.infer<typeof saveResultResponseSchema>;
export type SaveResultRequest = { goles_local: number; goles_visitante: number; version_esperada: number };
