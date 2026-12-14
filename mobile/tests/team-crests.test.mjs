import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { snapshotSchema } from '../src/data/remote/schemas.ts';
import { createLocalStorage } from '../src/data/local/repository.ts';
import { crestToShow, crestUrls, prefetchCrests } from '../src/features/torneos/crests.ts';
import { createTournamentSyncManager } from '../src/features/torneos/syncManager.ts';
import { loadCalendar } from '../src/features/torneos/views.ts';

const account = '00000000-0000-4000-8000-000000000001';
const tournamentId = '00000000-0000-4000-8000-000000000010';
const localId = '00000000-0000-4000-8000-000000000101';
const visitorId = '00000000-0000-4000-8000-000000000102';
const matchId = '00000000-0000-4000-8000-000000000201';
const CREST = 'https://crests.football-data.org/57.png';

function fixture(crests = [CREST, undefined]) {
  const team = (id, nombre, codigo, crest) => ({ id, nombre, codigo, ...(crest === undefined ? {} : { escudo_url: crest }) });
  return {
    torneo: { id: tournamentId, nombre: 'Copa', zona_horaria: 'America/Guayaquil', revision: 1 },
    equipos: [team(localId, 'Halcones', 'HAL', crests[0]), team(visitorId, 'Lobos', 'LOB', crests[1])],
    jornadas: [{
      numero: 1,
      partidos: [{
        id: matchId, torneo_id: tournamentId, equipo_local_id: localId, equipo_visitante_id: visitorId,
        jornada: 1, inicio_en: '2026-12-10T21:00:00Z', actualizado_en: '2026-12-10T15:00:00Z',
        estado: 'programado', goles_local: null, goles_visitante: null, version: 1,
      }],
    }],
    tabla: [localId, visitorId].map((equipo_id, index) => ({
      equipo_id, posicion: index + 1, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0,
    })),
    generado_en: '2026-12-10T15:05:00Z',
  };
}

class SQLiteAdapter {
  constructor() {
    this.connection = new DatabaseSync(':memory:');
    this.connection.exec('PRAGMA foreign_keys = OFF');
  }
  async execAsync(sql) { this.connection.exec(sql); }
  async runAsync(sql, ...params) { return this.connection.prepare(sql).run(...params); }
  async getAllAsync(sql, ...params) { return this.connection.prepare(sql).all(...params).map((row) => ({ ...row })); }
  async getFirstAsync(sql, ...params) {
    const row = this.connection.prepare(sql).get(...params);
    return row ? { ...row } : null;
  }
  async withTransactionAsync(task) {
    this.connection.exec('BEGIN');
    try { await task(); this.connection.exec('COMMIT'); } catch (error) { this.connection.exec('ROLLBACK'); throw error; }
  }
}

test('el esquema remoto acepta equipos con y sin escudo_url, también null', () => {
  const parsed = snapshotSchema.parse(fixture([CREST, undefined]));
  assert.deepEqual(parsed.equipos.map((team) => team.escudo_url), [CREST, null]);
  assert.equal(snapshotSchema.parse(fixture([null, null])).equipos[0].escudo_url, null);
});

test('una URL que no es https se trata como sin escudo sin invalidar el snapshot', () => {
  const parsed = snapshotSchema.parse(fixture(['http://crests.football-data.org/a.png', 'javascript:alert(1)']));
  assert.deepEqual(parsed.equipos.map((team) => team.escudo_url), [null, null]);
});

test('el repositorio guarda y lee escudo_url, y TeamView lo expone como crestUrl', async (t) => {
  const db = new SQLiteAdapter();
  t.after(() => db.connection.close());
  const repository = (await createLocalStorage(db)).openAccount(account);
  await repository.saveSnapshot(fixture([CREST, undefined]));
  const teams = await repository.getTeams(tournamentId);
  assert.deepEqual(teams.map((team) => [team.codigo, team.escudo_url]), [['HAL', CREST], ['LOB', null]]);
  const calendar = await loadCalendar(repository, tournamentId);
  const match = calendar.rounds[0].matches[0];
  assert.equal(match.home.crestUrl, CREST);
  assert.equal(match.away.crestUrl, null);
});

test('una base local versión 1 con datos migra a la 2 sin perderlos', async (t) => {
  const db = new SQLiteAdapter();
  t.after(() => db.connection.close());
  const repository = (await createLocalStorage(db)).openAccount(account);
  await repository.saveSnapshot(fixture([undefined, undefined]));
  // Simulate an install made by the 1.0.0 app.
  db.connection.exec('ALTER TABLE equipos DROP COLUMN escudo_url; PRAGMA user_version = 1;');
  const reopened = (await createLocalStorage(db)).openAccount(account);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 2);
  assert.deepEqual((await reopened.getTeams(tournamentId)).map((team) => [team.codigo, team.escudo_url]),
    [['HAL', null], ['LOB', null]]);
  assert.equal((await reopened.getCalendar(tournamentId))[0].partidos.length, 1);
  await reopened.saveSnapshot({ ...fixture([CREST, undefined]), generado_en: '2026-12-11T15:05:00Z' });
  assert.equal((await reopened.getTeams(tournamentId))[0].escudo_url, CREST);
});

test('la lógica de respaldo usa el escudo genérico sin URL o tras un fallo', () => {
  assert.equal(crestToShow(CREST, false), CREST);
  assert.equal(crestToShow(CREST, true), null);
  assert.equal(crestToShow(null, false), null);
  assert.equal(crestToShow(undefined, false), null);
});

test('prefetchCrests precarga URLs únicas y nunca lanza ni espera', async () => {
  const snapshot = fixture([CREST, CREST]);
  assert.deepEqual(crestUrls(snapshotSchema.parse(snapshot)), [CREST]);
  const seen = [];
  prefetchCrests(snapshotSchema.parse(snapshot), async (urls) => { seen.push(urls); });
  assert.deepEqual(seen, [[CREST]]);
  prefetchCrests(snapshotSchema.parse(fixture([undefined, undefined])), async (urls) => { seen.push(urls); });
  assert.equal(seen.length, 1);
  prefetchCrests(snapshotSchema.parse(snapshot), () => { throw new Error('boom'); });
  prefetchCrests(snapshotSchema.parse(snapshot), () => Promise.reject(new Error('offline')));
  let finished = false;
  prefetchCrests(snapshotSchema.parse(snapshot), () => new Promise(() => {}));
  finished = true;
  assert.ok(finished);
  await new Promise((resolve) => setImmediate(resolve));
});

test('una descarga guardada llama a onSnapshotSaved y un fallo del gancho no rompe la sincronización', async (t) => {
  const db = new SQLiteAdapter();
  t.after(() => db.connection.close());
  const repository = (await createLocalStorage(db)).openAccount(account);
  const saved = [];
  const manager = createTournamentSyncManager({
    fetchCatalog: async () => ({ torneos: [fixture().torneo] }),
    fetchSnapshot: async () => snapshotSchema.parse(fixture()),
    validateSession: async () => ({ status: 'valid' }),
    getRepository: async () => repository,
    onSnapshotSaved: (snapshot) => { saved.push(snapshot.equipos[0].escudo_url); throw new Error('hook failed'); },
  });
  manager.setActiveSession({ userId: account, token: 'tok' });
  const result = await manager.syncTournament(tournamentId, { validateSession: false });
  assert.equal(result.status, 'ok');
  assert.equal(result.outcome, 'saved');
  assert.deepEqual(saved, [CREST]);
  assert.equal((await repository.getTeams(tournamentId))[0].escudo_url, CREST);
});
