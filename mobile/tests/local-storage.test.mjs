import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createLocalStorage, StaleAccountError } from '../src/data/local/repository.ts';
import { findNextMatch } from '../src/features/torneos/views.ts';

const accountA = '00000000-0000-4000-8000-000000000001';
const accountB = '00000000-0000-4000-8000-000000000002';
const tournamentId = '00000000-0000-4000-8000-000000000010';
const localId = '00000000-0000-4000-8000-000000000101';
const visitorId = '00000000-0000-4000-8000-000000000102';
const matchId = '00000000-0000-4000-8000-000000000201';

function fixture(revision = 1) {
  return {
    torneo: { id: tournamentId, nombre: 'Copa Universitaria', zona_horaria: 'America/Guayaquil', revision },
    equipos: [
      { id: localId, nombre: 'Halcones', codigo: 'HAL' },
      { id: visitorId, nombre: 'Lobos', codigo: 'LOB' },
    ],
    jornadas: [{
      numero: 1,
      partidos: [{
        id: matchId, torneo_id: tournamentId, equipo_local_id: localId,
        equipo_visitante_id: visitorId, jornada: 1, inicio_en: '2026-12-10T21:00:00Z',
        actualizado_en: '2026-12-10T15:00:00Z', estado: 'programado',
        goles_local: null, goles_visitante: null, version: 1,
      }],
    }],
    tabla: [localId, visitorId].map((equipo_id, index) => ({
      equipo_id, posicion: index + 1, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0,
    })),
    generado_en: '2026-12-10T15:05:00Z',
  };
}

// Adaptador de las mismas operaciones async de Expo sobre SQLite real de Node.
class SQLiteAdapter {
  constructor(filename = ':memory:') {
    this.connection = new DatabaseSync(filename);
    this.connection.exec('PRAGMA foreign_keys = OFF');
    this.afterRun = undefined;
  }
  async execAsync(sql) { this.connection.exec(sql); }
  async runAsync(sql, ...params) {
    const result = this.connection.prepare(sql).run(...params);
    await this.afterRun?.(sql);
    return result;
  }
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
}

async function setup(context) {
  const db = new SQLiteAdapter();
  context.after(() => db.connection.close());
  const storage = await createLocalStorage(db);
  return { db, storage, repository: storage.openAccount(accountA) };
}

test('migra una base vacía y conserva datos al volver a aplicar la migración', async (t) => {
  const { db, repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  await createLocalStorage(db);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 2);
  assert.equal((await db.getFirstAsync('PRAGMA foreign_keys')).foreign_keys, 1);
  assert.equal((await repository.getTournament(tournamentId)).revision, 1);
});

test('el calendario, los detalles y la tabla sobreviven al cierre y reapertura', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'modo-torneo-sqlite-'));
  let db;
  try {
    const filename = join(directory, 'local.db');
    db = new SQLiteAdapter(filename);
    let storage = await createLocalStorage(db);
    await storage.openAccount(accountA).saveSnapshot(fixture());
    db.connection.close();
    db = new SQLiteAdapter(filename);
    storage = await createLocalStorage(db);
    const repository = storage.openAccount(accountA);
    assert.deepEqual(await repository.getCalendar(tournamentId), fixture().jornadas);
    assert.deepEqual(await repository.getMatch(tournamentId, matchId), fixture().jornadas[0].partidos[0]);
    assert.deepEqual(await repository.getStandings(tournamentId), fixture().tabla);
    assert.deepEqual(await repository.getTeams(tournamentId), fixture().equipos.map((team) => ({ ...team, escudo_url: null })));
    assert.equal((await repository.getTournament(tournamentId)).generado_en, fixture().generado_en);
  } finally {
    db?.connection.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('separa el catálogo de la revisión realmente descargada', async (t) => {
  const { repository } = await setup(t);
  await repository.saveCatalog({ torneos: [fixture().torneo] });
  assert.equal((await repository.listTournaments())[0].generado_en, null);
  assert.equal(await repository.getTournament(tournamentId), null);
  await repository.saveSnapshot(fixture());
  await repository.saveCatalog({ torneos: [fixture(3).torneo] });
  assert.equal((await repository.listTournaments())[0].revision, 3);
  assert.equal((await repository.getTournament(tournamentId)).revision, 1);
});

test('rechaza una revisión anterior y renueva la fecha de una revisión igual válida', async (t) => {
  const { repository } = await setup(t);
  await repository.saveSnapshot(fixture(2));
  assert.equal(await repository.saveSnapshot(fixture(1)), 'older-revision');
  assert.equal((await repository.getTournament(tournamentId)).revision, 2);
  const refreshed = fixture(2);
  refreshed.generado_en = '2026-12-11T10:00:00Z';
  await repository.saveSnapshot(refreshed);
  assert.equal((await repository.getTournament(tournamentId)).generado_en, refreshed.generado_en);
});

test('un fallo parcial revierte los datos y la fecha anterior y permite reintentar', async (t) => {
  const { db, repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  db.afterRun = (sql) => {
    if (sql.includes('INSERT INTO posiciones')) throw new Error('Interrupción simulada');
  };
  await assert.rejects(repository.saveSnapshot(fixture(2)), /Interrupción simulada/);
  db.afterRun = undefined;
  assert.equal((await repository.getTournament(tournamentId)).revision, 1);
  assert.equal((await repository.getTournament(tournamentId)).generado_en, fixture().generado_en);
  assert.deepEqual(await repository.getCalendar(tournamentId), fixture().jornadas);
  assert.deepEqual(await repository.getStandings(tournamentId), fixture().tabla);
  await repository.saveSnapshot(fixture(2));
});

test('rechaza payloads inválidos sin tocar la copia válida', async (t) => {
  const { repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  const invalids = [null, {}, fixture(0)];
  const wrongGoals = fixture(2);
  wrongGoals.jornadas[0].partidos[0].goles_local = 0;
  invalids.push(wrongGoals);
  const wrongTeam = fixture(2);
  wrongTeam.jornadas[0].partidos[0].equipo_local_id = accountB;
  invalids.push(wrongTeam);
  const duplicated = fixture(2);
  duplicated.equipos.push(duplicated.equipos[0]);
  invalids.push(duplicated);
  for (const invalid of invalids) {
    await assert.rejects(repository.saveSnapshot(invalid));
    assert.equal((await repository.getTournament(tournamentId)).revision, 1);
  }
});

test('las cuentas quedan aisladas y borrar una conserva la otra', async (t) => {
  const { storage, repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  const second = storage.openAccount(accountB);
  assert.deepEqual(await second.listTournaments(), []);
  assert.equal(await second.getMatch(tournamentId, matchId), null);
  await second.saveSnapshot(fixture(2));
  const first = storage.openAccount(accountA);
  assert.equal((await first.getTournament(tournamentId)).revision, 1);
  await first.clearAccount();
  await assert.rejects(first.listTournaments(), StaleAccountError);
  assert.equal((await storage.openAccount(accountB).getTournament(tournamentId)).revision, 2);
  assert.deepEqual(await storage.openAccount(accountA).listTournaments(), []);
});

test('una respuesta de una sesión anterior no puede escribir aunque sea la misma cuenta', async (t) => {
  const { storage, repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  const pending = repository.saveSnapshot(fixture(2));
  const nextSession = storage.openAccount(accountA);
  await assert.rejects(pending, StaleAccountError);
  assert.equal((await nextSession.getTournament(tournamentId)).revision, 1);
});

test('un cambio de cuenta durante la transacción provoca rollback', async (t) => {
  const { db, storage, repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  db.afterRun = (sql) => {
    if (sql.includes('INSERT INTO equipos')) storage.deactivateAccount();
  };
  await assert.rejects(repository.saveSnapshot(fixture(2)), StaleAccountError);
  db.afterRun = undefined;
  assert.equal((await storage.openAccount(accountA).getTournament(tournamentId)).revision, 1);
});

test('invalida el torneo completo y elimina sus filas dependientes', async (t) => {
  const { db, repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  await repository.invalidateTournament(tournamentId);
  assert.deepEqual(await repository.listTournaments(), []);
  assert.equal(await repository.getTournament(tournamentId), null);
  assert.deepEqual(await repository.getCalendar(tournamentId), []);
  assert.deepEqual(await repository.getStandings(tournamentId), []);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('la confirmación de un catálogo vacío elimina copias de acceso perdido', async (t) => {
  const { repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  await repository.saveCatalog({ torneos: [] });
  assert.deepEqual(await repository.listTournaments(), []);
  assert.equal(await repository.getMatch(tournamentId, matchId), null);
});

test('el guardado toma una copia del payload y serializa escrituras concurrentes', async (t) => {
  const { repository } = await setup(t);
  const snapshot = fixture(3);
  const first = repository.saveSnapshot(snapshot);
  snapshot.torneo.nombre = 'Mutación después de enviar';
  const second = repository.saveSnapshot(fixture(2));
  assert.deepEqual(await Promise.all([first, second]), ['saved', 'older-revision']);
  assert.equal((await repository.getTournament(tournamentId)).nombre, 'Copa Universitaria');
});

test('rechaza versiones futuras de la base sin alterar el esquema', async (t) => {
  const db = new SQLiteAdapter();
  t.after(() => db.connection.close());
  db.connection.exec('PRAGMA user_version = 3');
  await assert.rejects(createLocalStorage(db), /versión/);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 3);
});

test('conserva el marcador confirmado y su versión al actualizar el snapshot', async (t) => {
  const { repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  const updated = fixture(2);
  Object.assign(updated.jornadas[0].partidos[0], {
    estado: 'finalizado', goles_local: 2, goles_visitante: 1, version: 2,
  });
  Object.assign(updated.tabla[0], { pj: 1, pg: 1, gf: 2, gc: 1, dg: 1, puntos: 3 });
  Object.assign(updated.tabla[1], { pj: 1, pp: 1, gf: 1, gc: 2, dg: -1 });
  await repository.saveSnapshot(updated);
  assert.deepEqual(await repository.getMatch(tournamentId, matchId), updated.jornadas[0].partidos[0]);
  assert.deepEqual(await repository.getStandings(tournamentId), updated.tabla);
});

test('una descarga tardía de la misma revisión no retrocede la fecha visible', async (t) => {
  const { repository } = await setup(t);
  const recent = fixture(2);
  recent.generado_en = '2026-12-11T15:00:00Z';
  await repository.saveSnapshot(recent);
  assert.equal(await repository.saveSnapshot(fixture(2)), 'older-timestamp');
  assert.equal((await repository.getTournament(tournamentId)).generado_en, recent.generado_en);
});

test('una cuenta UUID conserva su identidad aunque cambien las mayúsculas', async (t) => {
  const { storage } = await setup(t);
  const id = 'abcdefab-0000-4000-8000-000000000001';
  await storage.openAccount(id).saveSnapshot(fixture());
  const sameAccount = storage.openAccount(id.toUpperCase());
  assert.equal((await sameAccount.listTournaments()).length, 1);
});

test('una migración interrumpida revierte tablas y versión y puede reintentarse', async (t) => {
  const db = new SQLiteAdapter();
  t.after(() => db.connection.close());
  const execute = db.execAsync.bind(db);
  db.execAsync = async (sql) => {
    await execute(sql);
    if (sql.includes('CREATE TABLE catalogo_torneos')) throw new Error('Migración interrumpida');
  };
  await assert.rejects(createLocalStorage(db), /Migración interrumpida/);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 0);
  assert.deepEqual(await db.getAllAsync("SELECT name FROM sqlite_master WHERE type = 'table'"), []);
  db.execAsync = execute;
  await createLocalStorage(db);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 2);
});

test('un fallo al guardar el catálogo conserva el catálogo y los snapshots anteriores', async (t) => {
  const { db, repository } = await setup(t);
  await repository.saveSnapshot(fixture());
  db.afterRun = (sql) => {
    if (sql.includes('DELETE FROM catalogo_torneos')) throw new Error('Catálogo interrumpido');
  };
  await assert.rejects(repository.saveCatalog({ torneos: [] }), /Catálogo interrumpido/);
  db.afterRun = undefined;
  assert.equal((await repository.listTournaments()).length, 1);
  assert.deepEqual(await repository.getMatch(tournamentId, matchId), fixture().jornadas[0].partidos[0]);
});

test('normaliza también los UUID del torneo, equipos y partido antes de guardar', async (t) => {
  const { repository } = await setup(t);
  const snapshot = fixture();
  const id = 'abcdefab-0000-4000-8000-000000000010';
  const teamId = 'abcdefab-0000-4000-8000-000000000101';
  const gameId = 'abcdefab-0000-4000-8000-000000000201';
  snapshot.torneo.id = id.toUpperCase();
  snapshot.equipos[0].id = teamId;
  snapshot.tabla[0].equipo_id = teamId.toUpperCase();
  Object.assign(snapshot.jornadas[0].partidos[0], {
    id: gameId.toUpperCase(), torneo_id: id, equipo_local_id: teamId.toUpperCase(),
  });
  await repository.saveSnapshot(snapshot);
  assert.equal((await repository.getTournament(id)).id, id);
  assert.equal((await repository.getMatch(id.toUpperCase(), gameId.toUpperCase())).id, gameId);
  assert.equal((await repository.getTeams(id))[0].id, teamId);
});

function largeFixture(revision = 1, teamCount = 20, roundCount = 38) {
  const uuid = (kind, n) => `00000000-0000-4000-8${kind}00-${String(n).padStart(12, '0')}`;
  const equipos = Array.from({ length: teamCount }, (_, i) => (
    { id: uuid(1, i + 1), nombre: `Equipo ${i + 1}`, codigo: `E${i + 1}`, escudo_url: null }));
  let next = 0;
  const jornadas = Array.from({ length: roundCount }, (_, r) => ({
    numero: r + 1,
    partidos: Array.from({ length: teamCount / 2 }, (_, i) => ({
      id: uuid(2, ++next), torneo_id: tournamentId, equipo_local_id: equipos[2 * i].id,
      equipo_visitante_id: equipos[2 * i + 1].id, jornada: r + 1, inicio_en: '2026-12-10T21:00:00Z',
      actualizado_en: '2026-12-10T15:00:00Z', estado: 'programado', goles_local: null, goles_visitante: null, version: 1,
    })),
  }));
  const tabla = equipos.map((team, i) => (
    { equipo_id: team.id, posicion: i + 1, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0 }));
  return { ...fixture(revision), equipos, jornadas, tabla };
}

test('guarda un torneo grande con pocas sentencias y conserva todas las filas', async (t) => {
  const { db, repository } = await setup(t);
  const snapshot = largeFixture();
  let statements = 0;
  db.afterRun = () => { statements++; };
  await repository.saveSnapshot(snapshot);
  db.afterRun = undefined;
  assert.ok(statements <= 20, `se esperaban pocas sentencias y hubo ${statements}`);
  assert.deepEqual(await repository.getCalendar(tournamentId), snapshot.jornadas);
  assert.deepEqual(await repository.getStandings(tournamentId), snapshot.tabla);
  assert.equal((await repository.getTeams(tournamentId)).length, 20);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('un fallo en un lote tardío de partidos revierte todo el snapshot grande', async (t) => {
  const { db, repository } = await setup(t);
  await repository.saveSnapshot(largeFixture());
  let partidoBatches = 0;
  db.afterRun = (sql) => {
    if (sql.includes('INSERT INTO partidos') && ++partidoBatches === 3) throw new Error('Interrupción simulada');
  };
  await assert.rejects(repository.saveSnapshot(largeFixture(2)), /Interrupción simulada/);
  db.afterRun = undefined;
  assert.equal((await repository.getTournament(tournamentId)).revision, 1);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS n FROM partidos')).n, 380);
});

test('getNextMatch coincide con findNextMatch sobre el calendario completo', async (t) => {
  const { repository } = await setup(t);
  const snapshot = largeFixture();
  const all = snapshot.jornadas.flatMap((round) => round.partidos);
  // Mixed offsets, a tie across rounds, and finished matches that must be skipped.
  all[0].estado = 'finalizado'; all[0].goles_local = 1; all[0].goles_visitante = 0;
  all[11].inicio_en = '2026-12-09T20:30:00+00:00';
  all[25].inicio_en = '2026-12-09T20:30:00Z';
  all[3].inicio_en = '2026-12-09T20:00:00Z';
  all[3].estado = 'finalizado'; all[3].goles_local = 2; all[3].goles_visitante = 2;
  await repository.saveSnapshot(snapshot);
  const expected = findNextMatch(await repository.getCalendar(tournamentId));
  assert.equal(expected.id, all[11].id);
  assert.deepEqual(await repository.getNextMatch(tournamentId), expected);

  for (const match of all) {
    match.estado = 'finalizado'; match.goles_local = 0; match.goles_visitante = 0;
  }
  await repository.saveSnapshot({ ...snapshot, torneo: { ...snapshot.torneo, revision: 2 } });
  assert.equal(await repository.getNextMatch(tournamentId), null);
});
