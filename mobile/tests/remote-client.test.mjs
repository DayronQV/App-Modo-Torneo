import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createApiClient } from '../src/data/remote/client.ts';
import { parseApiOrigin, buildUrl } from '../src/data/remote/config.ts';
import { createApi } from '../src/data/remote/endpoints.ts';
import { ApiError } from '../src/data/remote/errors.ts';
import { describeApiError } from '../src/data/remote/messages.ts';

const tournamentId = '00000000-0000-4000-8000-000000000010';
const localId = '00000000-0000-4000-8000-000000000101';
const visitorId = '00000000-0000-4000-8000-000000000102';
const matchId = '00000000-0000-4000-8000-000000000201';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function recorder(handler) {
  const calls = [];
  const fetchMock = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { calls, fetchMock };
}

function apiWith(handler, extra = {}) {
  const { calls, fetchMock } = recorder(handler);
  const api = createApi({ baseUrl: 'http://10.0.2.2:8000', fetch: fetchMock, getToken: () => 'tok-1', ...extra });
  return { api, calls };
}

async function rejects(promise, kind) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof ApiError, String(error));
    assert.equal(error.kind, kind);
    return true;
  });
}

const sessionBody = {
  sesion: {
    usuario: { id: '00000000-0000-4000-8000-000000000001', nombre: 'Org', correo: 'o@example.com', rol: 'organizador' },
    expira_en: '2026-12-17T15:00:00Z',
    acceso_offline_hasta: '2026-12-12T15:00:00Z',
  },
};
const matchBody = {
  id: matchId, torneo_id: tournamentId, equipo_local_id: localId, equipo_visitante_id: visitorId,
  jornada: 1, inicio_en: '2026-12-10T21:00:00Z', actualizado_en: '2026-12-10T22:40:00Z',
  estado: 'finalizado', goles_local: 2, goles_visitante: 1, version: 2,
};

test('config: accepts only an origin and strips trailing slash', () => {
  assert.equal(parseApiOrigin('http://10.0.2.2:8000/'), 'http://10.0.2.2:8000');
  assert.equal(parseApiOrigin(' https://api.ejemplo.com '), 'https://api.ejemplo.com');
  for (const bad of [undefined, '', 'api.ejemplo.com', 'ftp://x.com', 'https://x.com/api/v1', 'https://u:p@x.com', 'https://x.com?a=1']) {
    assert.throws(() => parseApiOrigin(bad), (e) => e instanceof ApiError && e.kind === 'config', String(bad));
  }
  assert.throws(() => parseApiOrigin('http://x.com', { requireHttps: true }), ApiError);
  assert.equal(parseApiOrigin('https://x.com', { requireHttps: true }), 'https://x.com');
});

test('prefix: /api/v1 is added once; /health is not versioned', async () => {
  assert.equal(buildUrl('https://x.com', '/torneos', true), 'https://x.com/api/v1/torneos');
  const { api, calls } = apiWith(() => json({ status: 'ok' }));
  await api.health();
  assert.equal(calls[0].url, 'http://10.0.2.2:8000/health');
  const { api: api2, calls: calls2 } = apiWith(() => json({ torneos: [] }));
  assert.deepEqual(await api2.listTournaments(), { torneos: [] });
  assert.equal(calls2[0].url, 'http://10.0.2.2:8000/api/v1/torneos');
});

test('bearer: sent on protected routes, never on login or health', async () => {
  const { api, calls } = apiWith(() => json({ torneos: [] }));
  await api.listTournaments();
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-1');
  await api.listTournaments({ token: 'explicit' });
  assert.equal(calls[1].init.headers.Authorization, 'Bearer explicit');

  const { api: open, calls: openCalls } = apiWith(() => json({ status: 'ok' }));
  await open.health();
  assert.equal(openCalls[0].init.headers.Authorization, undefined);
});

test('bearer: protected route without a token fails before any request', async () => {
  const { api, calls } = apiWith(() => json({}), { getToken: () => null });
  await rejects(api.listTournaments(), 'no-session');
  assert.equal(calls.length, 0);
});

test('login sends JSON body without Authorization and validates the response', async () => {
  const { api, calls } = apiWith(() => json({ token: 't', tipo_token: 'Bearer', ...sessionBody }));
  const result = await api.login({ correo: 'o@example.com', contrasena: 'x' });
  assert.equal(result.token, 't');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(calls[0].init.body), { correo: 'o@example.com', contrasena: 'x' });
});

test('204: logout resolves with no body; a 200 body is rejected', async () => {
  const { api, calls } = apiWith(() => new Response(null, { status: 204 }));
  assert.equal(await api.logout(), undefined);
  assert.equal(calls[0].init.method, 'DELETE');
  assert.equal(calls[0].url, 'http://10.0.2.2:8000/api/v1/auth/session');

  const { api: wrong } = apiWith(() => json({ ok: true }));
  await rejects(wrong.logout(), 'invalid-response');
  const { api: noBody } = apiWith(() => new Response(null, { status: 204 }));
  await rejects(noBody.getSession(), 'invalid-response');
});

test('no network: a failing fetch maps to network', async () => {
  const { api } = apiWith(() => { throw new TypeError('Network request failed'); });
  await rejects(api.listTournaments(), 'network');
});

test('timeout: aborts the request after timeoutMs', async () => {
  let aborted = false;
  const { api } = apiWith(
    (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => { aborted = true; reject(new DOMException('aborted', 'AbortError')); });
    }),
    { timeoutMs: 20 },
  );
  await rejects(api.listTournaments(), 'timeout');
  assert.equal(aborted, true);
});

test('default timeout is 8 seconds', async () => {
  const realSetTimeout = globalThis.setTimeout;
  const delays = [];
  globalThis.setTimeout = (fn, ms, ...rest) => { delays.push(ms); return realSetTimeout(fn, 0 && ms, ...rest); };
  try {
    const { api } = apiWith(() => json({ torneos: [] }));
    await api.listTournaments();
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }
  assert.ok(delays.includes(8000));
});

test('cancel: caller signal maps to cancelled, not timeout', async () => {
  const controller = new AbortController();
  const { api } = apiWith((_url, init) => new Promise((_r, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  }));
  const pending = api.listTournaments({ signal: controller.signal });
  controller.abort();
  await rejects(pending, 'cancelled');
  const { api: api2, calls } = apiWith(() => json({ torneos: [] }));
  await rejects(api2.listTournaments({ signal: AbortSignal.abort() }), 'cancelled');
  assert.ok(calls.length <= 1);
});

test('invalid response: non-JSON body and schema mismatch', async () => {
  const { api } = apiWith(() => new Response('<html>', { status: 200 }));
  await rejects(api.listTournaments(), 'invalid-response');
  const { api: mismatch } = apiWith(() => json({ torneos: [{ id: 'nope' }] }));
  await rejects(mismatch.listTournaments(), 'invalid-response');
  const { api: badHealth } = apiWith(() => json({ status: 'degraded' }));
  await rejects(badHealth.health(), 'invalid-response');
});

test('business error keeps status, codigo, mensaje and detalles', async () => {
  const body = {
    error: {
      codigo: 'VALIDACION', mensaje: 'Corrige los datos enviados.',
      detalles: [{ campo: 'goles_local', motivo: 'Debe ser un entero entre 0 y 99.' }],
    },
  };
  const { api } = apiWith(() => json(body, 422));
  await assert.rejects(
    api.saveResult(tournamentId, matchId, { goles_local: 100, goles_visitante: 0, version_esperada: 1 }),
    (error) => {
      assert.equal(error.kind, 'http');
      assert.equal(error.status, 422);
      assert.equal(error.codigo, 'VALIDACION');
      assert.equal(error.mensaje, 'Corrige los datos enviados.');
      assert.deepEqual(error.detalles, body.error.detalles);
      return true;
    },
  );
  const { api: conflict } = apiWith(() => json({ error: { codigo: 'CONFLICTO_VERSION', mensaje: 'x', detalles: [] } }, 409));
  await assert.rejects(conflict.getSnapshot(tournamentId), (e) => e.kind === 'http' && e.codigo === 'CONFLICTO_VERSION');
});

test('4xx without the contract body is an invalid response', async () => {
  const { api } = apiWith(() => new Response('Not Found', { status: 404 }));
  await assert.rejects(api.getSnapshot(tournamentId), (e) => e.kind === 'invalid-response' && e.status === 404);
});

test('5xx maps to unavailable, with or without the contract body', async () => {
  const { api } = apiWith(() => json({ error: { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: 'x', detalles: [] } }, 503));
  await assert.rejects(api.listTournaments(), (e) => e.kind === 'unavailable' && e.status === 503 && e.codigo === 'SERVICIO_NO_DISPONIBLE');
  const { api: health } = apiWith(() => json({ detail: 'Base de datos no disponible' }, 503));
  await assert.rejects(health.health(), (e) => e.kind === 'unavailable' && e.status === 503);
  const { api: proxy } = apiWith(() => new Response('Bad gateway', { status: 502 }));
  await rejects(proxy.listTournaments(), 'unavailable');
});

test('saveResult validates the confirmed match and encodes ids', async () => {
  const { api, calls } = apiWith(() => json({ partido: matchBody, revision_torneo: 4 }));
  const result = await api.saveResult(tournamentId, matchId, { goles_local: 2, goles_visitante: 1, version_esperada: 1 });
  assert.equal(result.revision_torneo, 4);
  assert.equal(calls[0].init.method, 'PUT');
  assert.equal(calls[0].url, `http://10.0.2.2:8000/api/v1/torneos/${tournamentId}/partidos/${matchId}/resultado`);
  await api.getMatch('a/b', matchId).catch(() => {});
  assert.ok(calls[1].url.includes('/torneos/a%2Fb/'));
});

test('missing config surfaces as a config error', async () => {
  const { api, calls } = apiWith(() => json({}), { baseUrl: undefined });
  await rejects(api.health(), 'config');
  assert.equal(calls.length, 0);
  const client = createApiClient({ baseUrl: 'http://x.com', requireHttps: true, fetch: async () => json({}) });
  await rejects(client.request({ path: '/health', versioned: false, auth: false, schema: { safeParse: () => ({ success: true, data: {} }) } }), 'config');
});

test('describeApiError returns Spanish copy per kind', () => {
  assert.match(describeApiError(new ApiError('network')), /Sin conexión/);
  assert.match(describeApiError(new ApiError('timeout')), /tardó/);
  assert.match(describeApiError(new ApiError('unavailable')), /no está disponible/);
  assert.match(describeApiError(new ApiError('invalid-response')), /inesperada/);
  assert.equal(describeApiError(new ApiError('http', { mensaje: 'Credenciales incorrectas.' })), 'Credenciales incorrectas.');
});
