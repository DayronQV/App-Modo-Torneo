import { createApiClient, type ApiClient, type ApiClientOptions, type RequestOptions } from './client.ts';
import {
  calendarSchema, catalogSchema, healthSchema, loginResponseSchema, matchResponseSchema,
  saveResultResponseSchema, sessionResponseSchema, snapshotSchema, standingsSchema,
  type SaveResultRequest,
} from './schemas.ts';

type CallOptions = Pick<RequestOptions, 'signal' | 'token'>;

const id = encodeURIComponent;

/** Typed API operations. Every server query goes through the shared client. */
export function createApi(clientOrOptions: ApiClient | ApiClientOptions) {
  const client = 'request' in clientOrOptions ? clientOrOptions : createApiClient(clientOrOptions);
  return {
    health: (call: Pick<RequestOptions, 'signal'> = {}) =>
      client.request({ path: '/health', versioned: false, auth: false, schema: healthSchema, ...call }),
    login: (credentials: { correo: string; contrasena: string }, call: Pick<RequestOptions, 'signal'> = {}) =>
      client.request({ method: 'POST', path: '/auth/login', auth: false, body: credentials, schema: loginResponseSchema, ...call }),
    getSession: (call: CallOptions = {}) =>
      client.request({ path: '/auth/session', schema: sessionResponseSchema, ...call }),
    logout: (call: CallOptions = {}) => client.requestEmpty({ method: 'DELETE', path: '/auth/session', ...call }),
    listTournaments: (call: CallOptions = {}) =>
      client.request({ path: '/torneos', schema: catalogSchema, ...call }),
    getCalendar: (tournamentId: string, call: CallOptions = {}) =>
      client.request({ path: `/torneos/${id(tournamentId)}/calendario`, schema: calendarSchema, ...call }),
    getMatch: (tournamentId: string, matchId: string, call: CallOptions = {}) =>
      client.request({ path: `/torneos/${id(tournamentId)}/partidos/${id(matchId)}`, schema: matchResponseSchema, ...call }),
    getStandings: (tournamentId: string, call: CallOptions = {}) =>
      client.request({ path: `/torneos/${id(tournamentId)}/tabla`, schema: standingsSchema, ...call }),
    getSnapshot: (tournamentId: string, call: CallOptions = {}) =>
      client.request({ path: `/torneos/${id(tournamentId)}/snapshot`, schema: snapshotSchema, ...call }),
    saveResult: (tournamentId: string, matchId: string, result: SaveResultRequest, call: CallOptions = {}) =>
      client.request({
        method: 'PUT', path: `/torneos/${id(tournamentId)}/partidos/${id(matchId)}/resultado`,
        body: result, schema: saveResultResponseSchema, ...call,
      }),
  };
}

export type Api = ReturnType<typeof createApi>;
