import type { LoginResponse } from '../../data/remote/schemas.ts';

export type Role = 'participante' | 'organizador';

export type SessionUser = { id: string; nombre: string; correo: string; rol: Role };

/** In-memory session. Persistence (issue #10) plugs in through SessionStorage. */
export type Session = {
  token: string;
  user: SessionUser;
  /** Server expiry, epoch milliseconds. */
  expiresAt: number;
  /** Last moment the offline permission is valid, epoch milliseconds. */
  offlineUntil: number;
};

/** Storage seam: issue #10 can replace the in-memory one with SecureStore. */
export type SessionStorage = {
  load(): Session | null | Promise<Session | null>;
  save(session: Session): void | Promise<void>;
  clear(): void | Promise<void>;
};

export function createMemoryStorage(): SessionStorage {
  let current: Session | null = null;
  return {
    load: () => current,
    save: (session) => {
      current = session;
    },
    clear: () => {
      current = null;
    },
  };
}

/** Maps the login response to the local session; local identity is `user.id`. */
export function toSession(response: LoginResponse): Session {
  const { usuario, expira_en, acceso_offline_hasta } = response.sesion;
  return {
    token: response.token,
    user: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo, rol: usuario.rol },
    expiresAt: Date.parse(expira_en),
    offlineUntil: Date.parse(acceso_offline_hasta),
  };
}

export function isSessionActive(session: Session | null, now: number = Date.now()): session is Session {
  return session !== null && session.expiresAt > now;
}

export function isOrganizer(session: Session | null): boolean {
  return session?.user.rol === 'organizador';
}

export function roleLabel(role: Role): string {
  return role === 'organizador' ? 'Organizador' : 'Participante';
}

/** Where a visitor should land: Torneos with a session, login otherwise. */
export function homeRoute(session: Session | null, now: number = Date.now()): '/torneos' | '/iniciar-sesion' {
  return isSessionActive(session, now) ? '/torneos' : '/iniciar-sesion';
}
