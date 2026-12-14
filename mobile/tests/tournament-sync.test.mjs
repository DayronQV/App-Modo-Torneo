import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { createLocalStorage } from '../src/data/local/repository.ts';
import { ApiError } from '../src/data/remote/errors.ts';
import { createTournamentSyncManager } from '../src/features/torneos/syncManager.ts';

const USER_A = '00000000-0000-4000-8000-000000000001';
const USER_B = '00000000-0000-4000-8000-000000000002';
const T1 = '00000000-0000-4000-8000-000000000010';
const T2 = '00000000-0000-4000-8000-000000000011';
const HAL = '00000000-0000-4000-8000-000000000101';
const LOB = '00000000-0000-4000-8000-000000000102';
const M1 = '00000000-0000-4000-8000-000000000201';

class SQLiteAdapter {
  constructor(filename = ':memory:') {
    this.connection = new DatabaseSync(filename);
    this.connection.exec('PRAGMA foreign_keys = OFF');
  }
  async execAsync(sql) { this.connection.exec(sql); }
  async runAsync(sql, ...params) { return this.connection.prepare(sql).run(...params); }
  async getAllAsync(sql, ...params) {
    return this.connection.prepare(sql).all(...params).map((row) => ({ ...row }));
  }
  async getFirstAsync(sql, ...params) {
    const row = this.connection.prepare(sql).get(...params);
    return row ? { ...row } : null;
  }
  async withTransactionAsync(task) {
    this.connection.exec('BEGIN');
    try {
      await task();
      this.connection.exec('COMMIT');
    } catch (error) {
      this.connection.exec('ROLLBACK');
      throw error;
    }
  }
  close() { this.connection.close(); }
}

function makeSnapshot({
  id = T1,
  name = 'Copa Universitaria',
  revision = 1,
  generadoEn = '2026-12-10T15:05:00Z',
  finished = false,
} = {}) {
  return {
    torneo: { id, nombre: name, zona_horaria: 'America/Guayaquil', revision },
    equipos: [
      { id: HAL, nombre: 'Halcones', codigo: 'HAL' },
      { id: LOB, nombre: 'Lobos', codigo: 'LOB' },
    ],
    jornadas: [{
      numero: 1,
      partidos: [{
        id: M1,
        torneo_id: id,
        equipo_local_id: HAL,
        equipo_visitante_id: LOB,
        jornada: 1,
        inicio_en: '2026-12-10T21:00:00Z',
        actualizado_en: finished ? '2026-12-10T22:40:00Z' : '2026-12-10T15:00:00Z',
        estado: finished ? 'finalizado' : 'programado',
        goles_local: finished ? 2 : null,
        goles_visitante: finished ? 1 : null,
        version: finished ? 2 : 1,
      }],
    }],
    tabla: finished
      ? [
          { equipo_id: HAL, posicion: 1, pj: 1, pg: 1, pe: 0, pp: 0, gf: 2, gc: 1, dg: 1, puntos: 3 },
          { equipo_id: LOB, posicion: 2, pj: 1, pg: 0, pe: 0, pp: 1, gf: 1, gc: 2, dg: -1, puntos: 0 },
        ]
      : [
          { equipo_id: HAL, posicion: 1, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0 },
          { equipo_id: LOB, posicion: 2, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0 },
        ],
    generado_en: generadoEn,
  };
}

async function setup({
  filename = ':memory:',
  fetchCatalog,
  fetchSnapshot,
  validateSession,
} = {}) {
  const db = new SQLiteAdapter(filename);
  const storage = await createLocalStorage(db);
  const repos = new Map();
  const getRepository = async (userId) => {
    const key = userId.toLowerCase();
    if (!repos.has(key)) repos.set(key, storage.openAccount(key));
    return repos.get(key);
  };
  let dataChanges = 0;
  let invalidations = 0;
  const calls = { catalog: 0, snapshot: 0, validate: 0 };

  const manager = createTournamentSyncManager({
    fetchCatalog: fetchCatalog ?? (async () => {
      calls.catalog += 1;
      return { torneos: [makeSnapshot().torneo] };
    }),
    fetchSnapshot: fetchSnapshot ?? (async () => {
      calls.snapshot += 1;
      return makeSnapshot();
    }),
    validateSession: validateSession ?? (async () => {
      calls.validate += 1;
      return { status: 'valid', session: { token: 'tok-a', user: { id: USER_A, nombre: 'Ana', correo: 'a@e.com', rol: 'participante' }, expiresAt: Date.now() + 1e6, offlineUntil: Date.now() + 1e6 } };
    }),
    getRepository,
    onSessionInvalid: async () => { invalidations += 1; },
    onDataChanged: () => { dataChanges += 1; },
  });
  manager.setActiveSession({ userId: USER_A, token: 'tok-a' });
  return {
    db, storage, manager, repos, calls, getRepository,
    get dataChanges() { return dataChanges; },
    get invalidations() { return invalidations; },
  };
}

test('initial download fetches catalog and auto-downloads a single tournament, surviving offline reopen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'modo-torneo-sync-'));
  const file = join(dir, 'modo-torneo.db');
  try {
    const env = await setup({ filename: file });
    const result = await env.manager.syncCatalog({ validateSession: false, autoDownloadSingle: true });
    assert.equal(result.status, 'ok');
    assert.equal(result.tournaments.length, 1);
    assert.equal(result.snapshot?.status, 'ok');
    assert.equal(result.snapshot?.outcome, 'saved');
    assert.equal(env.calls.validate, 0);
    assert.equal(env.calls.catalog, 1);
    assert.equal(env.calls.snapshot, 1);
    assert.equal(env.dataChanges, 2);
    env.db.close();

    // Reopen SQLite file without network and verify persisted snapshot.
    const reopenedDb = new SQLiteAdapter(file);
    const reopenedStorage = await createLocalStorage(reopenedDb);
    const repo = reopenedStorage.openAccount(USER_A);
    const tournament = await repo.getTournament(T1);
    assert.equal(tournament?.nombre, 'Copa Universitaria');
    assert.equal(tournament?.generado_en, '2026-12-10T15:05:00Z');
    const calendar = await repo.getCalendar(T1);
    assert.equal(calendar[0].partidos[0].id, M1);
    reopenedDb.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('multi-tournament catalog saves all entries without auto-downloading snapshots', async () => {
  const env = await setup({
    fetchCatalog: async () => ({
      torneos: [
        { id: T1, nombre: 'Copa A', zona_horaria: 'America/Guayaquil', revision: 1 },
        { id: T2, nombre: 'Copa B', zona_horaria: 'America/Guayaquil', revision: 1 },
      ],
    }),
  });
  const result = await env.manager.syncCatalog({ validateSession: false, autoDownloadSingle: true });
  assert.equal(result.status, 'ok');
  assert.equal(result.snapshot, undefined);
  assert.equal(env.calls.snapshot, 0);
  const repo = await env.getRepository(USER_A);
  const list = await repo.listTournaments();
  assert.equal(list.length, 2);
  assert.ok(list.every((item) => item.generado_en === null));
  env.db.close();
});

test('manual refresh re-validates session, applies remote changes and updates timestamp', async () => {
  let remote = makeSnapshot({ revision: 1, generadoEn: '2026-12-10T15:05:00Z', finished: false });
  const env = await setup({ fetchSnapshot: async () => remote });

  const first = await env.manager.syncTournament(T1, { validateSession: false });
  assert.equal(first.status, 'ok');

  remote = makeSnapshot({ revision: 2, generadoEn: '2026-12-10T22:45:00Z', finished: true });
  const refreshed = await env.manager.syncTournament(T1, { validateSession: true });
  assert.equal(refreshed.status, 'ok');
  assert.equal(refreshed.outcome, 'saved');
  assert.equal(env.calls.validate, 1);

  const repo = await env.getRepository(USER_A);
  const tournament = await repo.getTournament(T1);
  assert.equal(tournament?.revision, 2);
  assert.equal(tournament?.generado_en, '2026-12-10T22:45:00Z');
  const match = await repo.getMatch(T1, M1);
  assert.equal(match?.estado, 'finalizado');
  assert.equal(match?.goles_local, 2);
  assert.equal(match?.goles_visitante, 1);
  const standings = await repo.getStandings(T1);
  assert.equal(standings[0].puntos, 3);
  env.db.close();
});

test('deduplicates concurrent updates for the same account and tournament', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let snapshotFetches = 0;
  const env = await setup({
    fetchSnapshot: async () => {
      snapshotFetches += 1;
      await gate;
      return makeSnapshot();
    },
  });

  const p1 = env.manager.syncTournament(T1, { validateSession: true });
  const p2 = env.manager.syncTournament(T1.toUpperCase(), { validateSession: true });
  assert.equal(env.manager.getState().syncingTournaments.has(T1), true);
  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(snapshotFetches, 1);
  assert.equal(env.calls.validate, 1);
  assert.deepEqual(r1, r2);
  assert.equal(env.manager.getState().syncingTournaments.size, 0);
  env.db.close();
});

test('older revision is discarded while same revision renews timestamp', async () => {
  let remote = makeSnapshot({ revision: 3, generadoEn: '2026-12-10T16:00:00Z' });
  const env = await setup({ fetchSnapshot: async () => remote });

  assert.equal((await env.manager.syncTournament(T1, { validateSession: false })).status, 'ok');

  // Lower revision must be discarded, keeping revision 3 and its timestamp.
  remote = makeSnapshot({ revision: 2, generadoEn: '2026-12-10T17:00:00Z' });
  const older = await env.manager.syncTournament(T1, { validateSession: false });
  assert.equal(older.status, 'ok');
  assert.equal(older.outcome, 'older-revision');
  const repo = await env.getRepository(USER_A);
  assert.equal((await repo.getTournament(T1))?.revision, 3);
  assert.equal((await repo.getTournament(T1))?.generado_en, '2026-12-10T16:00:00Z');

  // Same revision with newer timestamp renews the visible date.
  remote = makeSnapshot({ revision: 3, generadoEn: '2026-12-10T18:00:00Z' });
  const same = await env.manager.syncTournament(T1, { validateSession: false });
  assert.equal(same.status, 'ok');
  assert.equal(same.outcome, 'saved');
  assert.equal((await repo.getTournament(T1))?.generado_en, '2026-12-10T18:00:00Z');
  env.db.close();
});

test('network, timeout, 5xx and invalid responses preserve previous snapshot and timestamp', async () => {
  let failWith = null;
  const env = await setup({
    fetchSnapshot: async () => {
      if (failWith) throw failWith;
      return makeSnapshot({ revision: 2, generadoEn: '2026-12-10T16:00:00Z', finished: true });
    },
  });

  await env.manager.syncTournament(T1, { validateSession: false });

  for (const error of [
    new ApiError('network'),
    new ApiError('timeout'),
    new ApiError('unavailable', { status: 503, codigo: 'SERVICIO_NO_DISPONIBLE' }),
    new ApiError('invalid-response'),
  ]) {
    failWith = error;
    const result = await env.manager.syncTournament(T1, { validateSession: false });
    assert.equal(result.status, 'error');
    const repo = await env.getRepository(USER_A);
    const saved = await repo.getTournament(T1);
    assert.equal(saved?.revision, 2);
    assert.equal(saved?.generado_en, '2026-12-10T16:00:00Z');
  }

  // Mismatched tournament ID in payload is also rejected without altering cache.
  failWith = null;
  const envMismatch = await setup({
    fetchSnapshot: async () => makeSnapshot({ id: T2 }),
  });
  const mismatch = await envMismatch.manager.syncTournament(T1, { validateSession: false });
  assert.equal(mismatch.status, 'error');
  assert.equal(mismatch.error.kind, 'invalid-response');
  env.db.close();
  envMismatch.db.close();
});

test('404 TORNEO_NO_ENCONTRADO invalidates the local copy of that tournament', async () => {
  let revoked = false;
  const env = await setup({
    fetchSnapshot: async () => {
      if (revoked) throw new ApiError('http', { status: 404, codigo: 'TORNEO_NO_ENCONTRADO', mensaje: 'No disponible' });
      return makeSnapshot();
    },
  });

  await env.manager.syncTournament(T1, { validateSession: false });
  const repo = await env.getRepository(USER_A);
  assert.ok(await repo.getTournament(T1));

  revoked = true;
  const result = await env.manager.syncTournament(T1, { validateSession: true });
  assert.equal(result.status, 'not-found');
  assert.equal(await repo.getTournament(T1), null);
  assert.deepEqual(await repo.listTournaments(), []);
  env.db.close();
});

test('authenticated catalog omitting a tournament removes its local copy', async () => {
  let includeT1 = true;
  const env = await setup({
    fetchCatalog: async () => ({
      torneos: includeT1 ? [makeSnapshot().torneo] : [],
    }),
  });

  await env.manager.syncCatalog({ autoDownloadSingle: true });
  const repo = await env.getRepository(USER_A);
  assert.ok(await repo.getTournament(T1));

  includeT1 = false;
  const result = await env.manager.syncCatalog({ validateSession: true });
  assert.equal(result.status, 'ok');
  assert.equal(await repo.getTournament(T1), null);
  assert.deepEqual(await repo.listTournaments(), []);
  env.db.close();
});

test('401 SESION_INVALIDA triggers session invalidation and preserves no partial writes', async () => {
  const env = await setup({
    fetchSnapshot: async () => {
      throw new ApiError('http', { status: 401, codigo: 'SESION_INVALIDA', mensaje: 'Inicia sesión' });
    },
  });
  const result = await env.manager.syncTournament(T1, { validateSession: false });
  assert.equal(result.status, 'session-invalid');
  assert.equal(env.invalidations, 1);
  env.db.close();
});

test('session switch or logout aborts in-flight download and discards late response before SQLite write', async () => {
  let release;
  let markStarted;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const gate = new Promise((resolve) => { release = resolve; });
  let aborted = false;

  const env = await setup({
    fetchSnapshot: async (_id, _token, signal) => {
      signal.addEventListener('abort', () => { aborted = true; });
      markStarted();
      await gate;
      return makeSnapshot();
    },
  });

  const pending = env.manager.syncTournament(T1, { validateSession: false });
  await started;
  // Switch to account B while user A's download is still in flight.
  env.manager.setActiveSession({ userId: USER_B, token: 'tok-b' });
  release();
  const result = await pending;
  assert.equal(aborted, true);
  assert.equal(result.status, 'cancelled');

  // Verify neither user A nor user B received the late snapshot.
  const repoB = await env.getRepository(USER_B);
  assert.equal(await repoB.getTournament(T1), null);
  const repoA = env.storage.openAccount(USER_A);
  assert.equal(await repoA.getTournament(T1), null);
  env.db.close();
});

test('downloads several tournaments one at a time, in order, and shows all of them as syncing', async () => {
  const gates = new Map();
  const order = [];
  let running = 0;
  let maxRunning = 0;
  const env = await setup({
    fetchSnapshot: async (id) => {
      order.push(id);
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => gates.set(id, resolve));
      running -= 1;
      return makeSnapshot({ id });
    },
  });

  const first = env.manager.syncTournament(T1, { validateSession: false });
  const second = env.manager.syncTournament(T2, { validateSession: false });
  assert.deepEqual([...env.manager.getState().syncingTournaments].sort(), [T1, T2]);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(order, [T1]);
  gates.get(T1)();
  assert.equal((await first).status, 'ok');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(order, [T1, T2]);
  gates.get(T2)();
  assert.equal((await second).status, 'ok');
  assert.equal(maxRunning, 1);
  assert.equal(env.manager.getState().syncingTournaments.size, 0);
  env.db.close();
});

test('a failed download does not block the next one in the queue', async () => {
  const env = await setup({
    fetchSnapshot: async (id) => {
      if (id === T1) throw new ApiError('network', { mensaje: 'sin conexión' });
      return makeSnapshot({ id });
    },
  });
  const [first, second] = await Promise.all([
    env.manager.syncTournament(T1, { validateSession: false }),
    env.manager.syncTournament(T2, { validateSession: false }),
  ]);
  assert.equal(first.status, 'error');
  assert.equal(second.status, 'ok');
  env.db.close();
});

test('a session change cancels downloads that were still waiting in the queue', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const fetched = [];
  const env = await setup({
    fetchSnapshot: async (id) => {
      fetched.push(id);
      await gate;
      return makeSnapshot({ id });
    },
  });
  const first = env.manager.syncTournament(T1, { validateSession: false });
  const second = env.manager.syncTournament(T2, { validateSession: false });
  await new Promise((resolve) => setTimeout(resolve, 10));
  env.manager.setActiveSession({ userId: USER_B, token: 'tok-b' });
  release();
  assert.equal((await first).status, 'cancelled');
  assert.equal((await second).status, 'cancelled');
  assert.deepEqual(fetched, [T1]);
  env.db.close();
});
