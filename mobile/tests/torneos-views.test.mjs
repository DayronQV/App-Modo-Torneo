import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatKickoff, formatTimestamp, lastUpdateLabel } from '../src/features/torneos/dates.ts';
import { createAccountReader } from '../src/features/torneos/reader.ts';
import {
  defaultRoundNumber, findNextMatch, loadCalendar, loadDefaultTournamentId, loadHome, loadMatchDetail, loadStandings,
  resolveSelectedRound, roundNavigation, teamColor,
} from '../src/features/torneos/views.ts';

const T1 = '00000000-0000-4000-8000-000000000010';
const T2 = '00000000-0000-4000-8000-000000000011';
const HAL = '00000000-0000-4000-8000-000000000101';
const LOB = '00000000-0000-4000-8000-000000000102';
const TIT = '00000000-0000-4000-8000-000000000103';
const M1 = '00000000-0000-4000-8000-000000000201';
const M2 = '00000000-0000-4000-8000-000000000202';
const M3 = '00000000-0000-4000-8000-000000000203';

const teams = [
  { id: HAL, nombre: 'Halcones', codigo: 'HAL' },
  { id: LOB, nombre: 'Lobos', codigo: 'LOB' },
  { id: TIT, nombre: 'Titanes', codigo: 'TIT' },
];
const match = (id, jornada, local, visitante, inicio, extra = {}) => ({
  id, torneo_id: T1, equipo_local_id: local, equipo_visitante_id: visitante, jornada,
  inicio_en: inicio, actualizado_en: '2026-12-10T15:00:00Z', estado: 'programado',
  goles_local: null, goles_visitante: null, version: 1, ...extra,
});
const rounds = [
  { numero: 1, partidos: [
    match(M1, 1, HAL, LOB, '2026-12-10T21:00:00Z', { estado: 'finalizado', goles_local: 2, goles_visitante: 1, version: 3 }),
  ] },
  { numero: 2, partidos: [
    match(M3, 2, LOB, TIT, '2026-12-17T21:00:00Z'),
    match(M2, 2, TIT, HAL, '2026-12-16T23:00:00Z'),
  ] },
];
// Deliberately not sorted by points to prove the API order is preserved.
const standings = [
  { posicion: 1, equipo_id: TIT, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dg: 0, puntos: 0 },
  { posicion: 2, equipo_id: HAL, pj: 1, pg: 1, pe: 0, pp: 0, gf: 2, gc: 1, dg: 1, puntos: 3 },
  { posicion: 3, equipo_id: LOB, pj: 1, pg: 0, pe: 0, pp: 1, gf: 1, gc: 2, dg: -1, puntos: 0 },
];

function fakeRepository({ downloaded = true, calls = [] } = {}) {
  const tournament = { id: T1, nombre: 'Copa Universitaria', zona_horaria: 'America/Guayaquil', revision: 1, generado_en: '2026-12-10T20:40:00Z' };
  return {
    calls,
    async listTournaments() {
      calls.push('list');
      return [
        { id: T2, nombre: 'Amistoso', zona_horaria: 'America/Guayaquil', revision: 1, generado_en: null },
        { id: T1, nombre: tournament.nombre, zona_horaria: tournament.zona_horaria, revision: 1, generado_en: downloaded ? tournament.generado_en : null },
      ];
    },
    async getTournament(id) { return downloaded && id === T1 ? tournament : null; },
    async getTeams() { return teams; },
    async getCalendar() { return rounds; },
    async getNextMatch() {
      return findNextMatch(rounds);
    },
    async getMatch(_t, id) { return rounds.flatMap((r) => r.partidos).find((m) => m.id === id) ?? null; },
    async getStandings() { return standings; },
  };
}

test('formats Guayaquil date and time without Intl', () => {
  assert.equal(formatTimestamp('2026-12-10T20:40:00Z'), '10 dic 2026, 15:40');
  assert.equal(formatKickoff('2026-12-10T21:00:00Z', { weekday: true }), 'Jue 10 dic · 16:00');
  assert.equal(formatKickoff('2026-12-10T21:00:00Z'), '10 dic · 16:00');
});

test('crosses to the previous local day and year before 05:00 UTC', () => {
  assert.equal(formatTimestamp('2027-01-01T03:30:00Z'), '31 dic 2026, 22:30');
  assert.equal(formatKickoff('2027-01-01T03:30:00+00:00', { weekday: true }), 'Jue 31 dic · 22:30');
});

test('falls back safely on missing or invalid dates', () => {
  assert.equal(formatTimestamp(null), null);
  assert.equal(formatTimestamp('no es una fecha'), null);
  assert.equal(lastUpdateLabel(undefined), 'Sin fecha de actualización');
  assert.equal(lastUpdateLabel('xx'), 'Sin fecha de actualización');
  assert.equal(formatKickoff('xx'), 'Fecha por confirmar');
});

test('calendar resolves team names, states and scores', async () => {
  const view = await loadCalendar(fakeRepository(), T1);
  assert.equal(view.state, 'ready');
  assert.equal(view.tournamentName, 'Copa Universitaria');
  assert.equal(view.lastUpdate, '10 dic 2026, 15:40');
  assert.deepEqual(view.rounds.map((r) => r.number), [1, 2]);
  const finished = view.rounds[0].matches[0];
  assert.equal(finished.home.name, 'Halcones');
  assert.equal(finished.away.name, 'Lobos');
  assert.equal(finished.statusLabel, 'Finalizado');
  assert.equal(finished.scoreLabel, '2 – 1');
  assert.equal(finished.version, 3);
  const scheduled = view.rounds[1].matches[0];
  assert.equal(scheduled.statusLabel, 'Programado');
  assert.equal(scheduled.scoreLabel, null);
  assert.equal(scheduled.kickoff, '17 dic · 16:00');
});

test('unknown team ids get a neutral name instead of crashing', async () => {
  const repository = { ...fakeRepository(), async getTeams() { return []; } };
  const view = await loadCalendar(repository, T1);
  assert.equal(view.rounds[0].matches[0].home.name, 'Equipo por definir');
});

test('not-downloaded state for tournaments without a copy or with an invalid id', async () => {
  const empty = fakeRepository({ downloaded: false });
  assert.deepEqual(await loadCalendar(empty, T1), { state: 'not-downloaded' });
  assert.deepEqual(await loadStandings(empty, T1), { state: 'not-downloaded' });
  assert.deepEqual(await loadMatchDetail(empty, T1, M1), { state: 'not-downloaded' });
  assert.deepEqual(await loadCalendar(fakeRepository(), 'abc'), { state: 'not-downloaded' });
  assert.deepEqual(await loadCalendar(fakeRepository(), undefined), { state: 'not-downloaded' });
});

test('valid copy without matches or standings is an empty list, not an error', async () => {
  const repository = { ...fakeRepository(), async getCalendar() { return []; }, async getStandings() { return []; } };
  const calendar = await loadCalendar(repository, T1);
  assert.equal(calendar.state, 'ready');
  assert.equal(calendar.empty, true);
  const table = await loadStandings(repository, T1);
  assert.equal(table.state, 'ready');
  assert.equal(table.empty, true);
});

test('match detail keeps id and version, and reports unknown matches', async () => {
  const detail = await loadMatchDetail(fakeRepository(), T1, M1);
  assert.equal(detail.state, 'ready');
  assert.equal(detail.match.id, M1);
  assert.equal(detail.match.version, 3);
  assert.deepEqual([detail.match.homeGoals, detail.match.awayGoals], [2, 1]);
  assert.equal(detail.match.kickoffWithWeekday, 'Jue 10 dic · 16:00');
  assert.equal(detail.lastUpdate, '10 dic 2026, 15:40');
  const missing = await loadMatchDetail(fakeRepository(), T1, '00000000-0000-4000-8000-0000000009ff');
  assert.deepEqual(missing, { state: 'not-found', tournamentName: 'Copa Universitaria' });
  assert.equal((await loadMatchDetail(fakeRepository(), T1, 'nope')).state, 'not-found');
});

test('standings keep the API order and expose every column', async () => {
  const view = await loadStandings(fakeRepository(), T1);
  assert.equal(view.state, 'ready');
  assert.deepEqual(view.rows.map((r) => r.team.name), ['Titanes', 'Halcones', 'Lobos']);
  assert.deepEqual(view.rows.map((r) => r.position), [1, 2, 3]);
  const row = view.rows[1];
  assert.deepEqual(
    [row.played, row.won, row.drawn, row.lost, row.goalsFor, row.goalsAgainst, row.goalDifference, row.points],
    [1, 1, 0, 0, 2, 1, 1, 3],
  );
  assert.equal(view.rows[2].goalDifference, -1);
});

test('home picks the most recent downloaded tournament and its next match', async () => {
  const home = await loadHome(fakeRepository());
  assert.deepEqual(home.tournaments.map((t) => [t.name, t.downloaded]), [['Amistoso', false], ['Copa Universitaria', true]]);
  assert.equal(home.featured.tournament.id, T1);
  assert.equal(home.featured.next.id, M2);
  assert.equal(findNextMatch([{ numero: 1, partidos: [rounds[0].partidos[0]] }]), null);
  assert.equal(await loadDefaultTournamentId(fakeRepository()), T1);
});

test('default tournament falls back to the first catalog entry, or null', async () => {
  assert.equal(await loadDefaultTournamentId(fakeRepository({ downloaded: false })), T2);
  const none = { ...fakeRepository(), async listTournaments() { return []; } };
  assert.equal(await loadDefaultTournamentId(none), null);
  const home = await loadHome(none);
  assert.deepEqual(home, { tournaments: [], featured: null });
});

test('team colors are stable', () => {
  assert.equal(teamColor(HAL), teamColor(HAL));
  assert.match(teamColor(LOB), /^#[0-9A-F]{6}$/);
});

test('reader discards stale accounts and never throws', async () => {
  const stale = Object.assign(new Error('x'), { name: 'StaleAccountError' });
  const staleRead = createAccountReader(async () => ({ async listTournaments() { throw stale; } }));
  assert.deepEqual(await staleRead('u', (r) => r.listTournaments()), { kind: 'stale' });
  const failingRead = createAccountReader(async () => { throw new Error('db'); });
  assert.deepEqual(await failingRead('u', async () => 1), { kind: 'error' });
  const okRead = createAccountReader(async () => ({}));
  assert.deepEqual(await okRead('u', async () => 7), { kind: 'ok', value: 7 });
});

test('reader serializes overlapping reads', async () => {
  const order = [];
  const read = createAccountReader(async () => ({}));
  const slow = read('u', async () => { order.push('a1'); await new Promise((r) => setTimeout(r, 20)); order.push('a2'); });
  const fast = read('u', async () => { order.push('b'); });
  await Promise.all([slow, fast]);
  assert.deepEqual(order, ['a1', 'a2', 'b']);
});

test('day boundary in Guayaquil sits exactly at 05:00 UTC', () => {
  assert.equal(formatTimestamp('2026-12-11T04:59:59Z'), '10 dic 2026, 23:59');
  assert.equal(formatTimestamp('2026-12-11T05:00:00Z'), '11 dic 2026, 00:00');
  assert.equal(formatKickoff('2026-12-11T05:00:00Z', { weekday: true }), 'Vie 11 dic · 00:00');
  assert.equal(formatKickoff('2026-12-11T04:59:00Z', { weekday: true }), 'Jue 10 dic · 23:59');
  // No daylight saving: July uses the same offset as December.
  assert.equal(formatTimestamp('2026-07-01T12:00:00Z'), '1 jul 2026, 07:00');
});

test('default round is the one with the next scheduled match', async () => {
  assert.equal(defaultRoundNumber(rounds), 2);
  // The earliest scheduled match wins even when it is in a later list position or an earlier round has none left.
  const mixed = [
    { numero: 4, partidos: [match(M1, 4, HAL, LOB, '2026-12-20T21:00:00Z')] },
    { numero: 3, partidos: [match(M2, 3, LOB, TIT, '2026-12-12T21:00:00Z')] },
    { numero: 2, partidos: [match(M3, 2, TIT, HAL, '2026-12-01T21:00:00Z', { estado: 'finalizado', goles_local: 0, goles_visitante: 0 })] },
  ];
  assert.equal(defaultRoundNumber(mixed), 3);
  assert.equal((await loadCalendar(fakeRepository(), T1)).defaultRound, 2);
});

test('default round falls back to the last round when nothing is scheduled', () => {
  const played = { estado: 'finalizado', goles_local: 1, goles_visitante: 0 };
  const finished = [
    { numero: 1, partidos: [match(M1, 1, HAL, LOB, '2026-12-01T21:00:00Z', played)] },
    { numero: 2, partidos: [match(M2, 2, LOB, TIT, '2026-12-08T21:00:00Z', played)] },
    { numero: 3, partidos: [] },
  ];
  // Empty rounds are never offered, so the last round with matches is 2.
  assert.equal(defaultRoundNumber(finished), 2);
});

test('default round handles non-contiguous numbers, a single round and no matches', () => {
  const sparse = [
    { numero: 5, partidos: [match(M1, 5, HAL, LOB, '2026-12-01T21:00:00Z', { estado: 'finalizado', goles_local: 1, goles_visitante: 1 })] },
    { numero: 9, partidos: [match(M2, 9, LOB, TIT, '2026-12-30T21:00:00Z')] },
    { numero: 12, partidos: [match(M3, 12, TIT, HAL, '2027-01-10T21:00:00Z')] },
  ];
  assert.equal(defaultRoundNumber(sparse), 9);
  assert.equal(defaultRoundNumber([sparse[0]]), 5);
  assert.equal(defaultRoundNumber([rounds[1]]), 2);
  assert.equal(defaultRoundNumber([]), null);
  assert.equal(defaultRoundNumber([{ numero: 1, partidos: [] }]), null);
});

test('selection is kept while the round exists, otherwise it falls back', () => {
  assert.equal(resolveSelectedRound([1, 2, 3], 1, 3), 1);
  assert.equal(resolveSelectedRound([1, 2, 3], null, 2), 2);
  assert.equal(resolveSelectedRound([1, 2, 3], 7, 2), 2);
  // Fallback missing or no longer available: use the last round.
  assert.equal(resolveSelectedRound([4, 6], 5, null), 6);
  assert.equal(resolveSelectedRound([4, 6], 5, 9), 6);
  assert.equal(resolveSelectedRound([], 1, 1), null);
});

test('round navigation walks the available numbers in order and stops at both ends', () => {
  assert.deepEqual(roundNavigation([5, 9, 12], 9), { previous: 5, next: 12, last: 12 });
  assert.deepEqual(roundNavigation([5, 9, 12], 5), { previous: null, next: 9, last: 12 });
  assert.deepEqual(roundNavigation([5, 9, 12], 12), { previous: 9, next: null, last: 12 });
  assert.deepEqual(roundNavigation([12, 5, 9], 9), { previous: 5, next: 12, last: 12 });
  assert.deepEqual(roundNavigation([3], 3), { previous: null, next: null, last: 3 });
  assert.deepEqual(roundNavigation([], null), { previous: null, next: null, last: null });
});
