import { z } from 'zod';

import type { Session, SessionStorage } from './session.ts';

/** Minimal key-value backend. SecureStore in the app, a fake in tests. */
export type SecureBackend = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
};

// SecureStore keys accept only letters, digits, ".", "-" and "_".
export const SESSION_STORAGE_KEY = 'modo-torneo.session.v1';

const storedSessionSchema = z.object({
  token: z.string().min(1),
  user: z.object({
    id: z.string().min(1),
    nombre: z.string(),
    correo: z.string(),
    rol: z.enum(['participante', 'organizador']),
  }),
  expiresAt: z.number().finite(),
  offlineUntil: z.number().finite(),
});

/**
 * Persists the whole session (token, user, `expiresAt`, `offlineUntil`) as one entry,
 * so a partial write can never leave a token without its expiry.
 * Unreadable or tampered content is deleted and treated as "no session".
 */
export function createSecureSessionStorage(backend: SecureBackend): SessionStorage {
  return {
    async load(): Promise<Session | null> {
      let raw: string | null;
      try {
        raw = await backend.getItem(SESSION_STORAGE_KEY);
      } catch {
        return null;
      }
      if (raw === null) return null;
      try {
        return storedSessionSchema.parse(JSON.parse(raw));
      } catch {
        await backend.deleteItem(SESSION_STORAGE_KEY).catch(() => undefined);
        return null;
      }
    },
    save: (session) => backend.setItem(SESSION_STORAGE_KEY, JSON.stringify(session)),
    clear: () => backend.deleteItem(SESSION_STORAGE_KEY),
  };
}
