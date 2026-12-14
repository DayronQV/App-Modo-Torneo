import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError } from '../src/data/remote/errors.ts';
import { classifyApiError } from '../src/features/diagnostics/errorPolicy.ts';
import {
  MAX_GOALS, clampGoals, createResultSubmitter, describeOutcome, mapValidationDetails, validateGoals, validateScore,
} from '../src/features/torneos/resultSubmission.ts';

const MATCH = { id: 'm1' };
const RESPONSE = { partido: MATCH, revision_torneo: 5 };
const INPUT = { home: 2, away: 1, version: 3 };
const okSync = (revision = 5) => ({ status: 'ok', outcome: 'saved', tournamentId: 't', revision, generadoEn: 'x' });

function setup({ save, sync = async () => okSync(), online = true } = {}) {
  const calls = { save: [], refresh: 0 };
  const submitter = createResultSubmitter({
    saveResult: async (request) => {
      calls.save.push(request);
      return save ? save(request) : RESPONSE;
    },
    refresh: async () => {
      calls.refresh += 1;
      return sync();
    },
    classify: (error) => classifyApiError(error, { deviceOnline: online }),
  });
  return { submitter, calls };
}

test('goals validation accepts integers 0..99 only', () => {
  for (const value of [0, 1, 50, 99]) assert.equal(validateGoals(value), null);
  for (const value of [-1, 100, 1.5, NaN, Infinity, '2', null, undefined]) assert.notEqual(validateGoals(value), null);
  assert.deepEqual(Object.keys(validateScore({ home: 100, away: -1 })).sort(), ['away', 'home']);
  assert.deepEqual(validateScore({ home: 0, away: 99 }), {});
});

test('clampGoals keeps stepper values in range', () => {
  assert.equal(clampGoals(-5), 0);
  assert.equal(clampGoals(120), MAX_GOALS);
  assert.equal(clampGoals(3.9), 3);
  assert.equal(clampGoals(NaN), 0);
});

test('invalid input never reaches the server', async () => {
  const { submitter, calls } = setup();
  const outcome = await submitter.submit({ home: 100, away: 0, version: 1 });
  assert.equal(outcome.status, 'invalid-input');
  assert.ok(outcome.fields.home);
  assert.equal(calls.save.length, 0);
  assert.equal(calls.refresh, 0);
});

test('success sends the contract body and refreshes the snapshot', async () => {
  const { submitter, calls } = setup();
  const outcome = await submitter.submit(INPUT);
  assert.equal(outcome.status, 'confirmed');
  assert.deepEqual(calls.save, [{ goles_local: 2, goles_visitante: 1, version_esperada: 3 }]);
  assert.equal(calls.refresh, 1);
  assert.equal(describeOutcome(outcome).tone, 'ok');
});

test('success but refresh failed reports a saved score with a pending local table', async () => {
  for (const sync of [
    async () => ({ status: 'error', error: new ApiError('network') }),
    async () => ({ status: 'cancelled' }),
    async () => { throw new Error('boom'); },
    async () => okSync(4), // snapshot older than the confirmed revision
  ]) {
    const { submitter } = setup({ sync });
    const outcome = await submitter.submit(INPUT);
    assert.equal(outcome.status, 'confirmed-refresh-pending');
    const message = describeOutcome(outcome);
    assert.equal(message.tone, 'warning');
    assert.match(message.message, /guardó/);
    assert.match(message.message, /pendiente/);
  }
});

test('double submit is blocked while a request is in flight', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { submitter, calls } = setup({ save: async () => { await gate; return RESPONSE; } });
  const first = submitter.submit(INPUT);
  assert.equal(submitter.isSubmitting(), true);
  const second = await submitter.submit(INPUT);
  assert.equal(second.status, 'busy');
  assert.equal(describeOutcome(second), null);
  release();
  assert.equal((await first).status, 'confirmed');
  assert.equal(calls.save.length, 1);
  assert.equal(submitter.isSubmitting(), false);
  assert.equal((await submitter.submit(INPUT)).status, 'confirmed');
});

test('network failure, outage, timeout, 5xx and bad body are NOT confirmed and never refresh', async () => {
  const errors = [
    new ApiError('network'),
    new ApiError('timeout'),
    new ApiError('unavailable', { status: 503, codigo: 'SERVICIO_NO_DISPONIBLE' }),
    new ApiError('unavailable', { status: 500, codigo: 'ERROR_INTERNO' }),
    new ApiError('invalid-response', { status: 200 }),
  ];
  for (const error of errors) {
    const { submitter, calls } = setup({ save: async () => { throw error; } });
    const outcome = await submitter.submit(INPUT);
    assert.equal(outcome.status, 'not-confirmed', error.kind);
    assert.equal(outcome.error.preserveLocalData, true);
    assert.equal(calls.refresh, 0, 'a failure must not touch local data');
    const message = describeOutcome(outcome);
    assert.equal(message.tone, 'error');
    assert.match(message.message, /Se conserva el resultado anterior/);
  }
});

test('no Internet and backend down show different copy', async () => {
  const offline = setup({ save: async () => { throw new ApiError('network'); }, online: false });
  const down = setup({ save: async () => { throw new ApiError('network'); }, online: true });
  assert.equal((await offline.submitter.submit(INPUT)).error.category, 'no-internet');
  assert.equal((await down.submitter.submit(INPUT)).error.category, 'server-unavailable');
});

test('409 refreshes the detail first and then allows a retry with the new version', async () => {
  const { submitter, calls } = setup({
    save: async () => { throw new ApiError('http', { status: 409, codigo: 'CONFLICTO_VERSION', mensaje: 'cambió' }); },
  });
  const outcome = await submitter.submit(INPUT);
  assert.equal(outcome.status, 'conflict');
  assert.equal(outcome.refreshed, true);
  assert.equal(calls.refresh, 1);
  assert.match(describeOutcome(outcome).message, /vigente/);
});

test('409 with a failed refresh does not resend the stale version until the detail is refreshed', async () => {
  let syncOk = false;
  const { submitter, calls } = setup({
    save: async () => { throw new ApiError('http', { status: 409, codigo: 'CONFLICTO_VERSION' }); },
    sync: async () => (syncOk ? okSync() : { status: 'error', error: new ApiError('network') }),
  });
  const first = await submitter.submit(INPUT);
  assert.equal(first.refreshed, false);
  const again = await submitter.submit(INPUT);
  assert.equal(again.status, 'conflict');
  assert.equal(calls.save.length, 1, 'stale version is not resent');
  syncOk = true;
  const third = await submitter.submit(INPUT);
  assert.equal(third.refreshed, true);
  // After a successful refresh the next send may go out (with the new version).
  await submitter.submit({ ...INPUT, version: 4 });
  assert.equal(calls.save.length, 2);
  assert.equal(calls.save[1].version_esperada, 4);
});

test('403 is a permission error and changes nothing locally', async () => {
  const { submitter, calls } = setup({
    save: async () => { throw new ApiError('http', { status: 403, codigo: 'PERMISO_DENEGADO' }); },
  });
  const outcome = await submitter.submit(INPUT);
  assert.equal(outcome.status, 'forbidden');
  assert.equal(calls.refresh, 0);
});

test('422 maps details to the score fields', async () => {
  const { submitter, calls } = setup({
    save: async () => {
      throw new ApiError('http', {
        status: 422,
        codigo: 'VALIDACION',
        detalles: [
          { campo: 'body.goles_local', motivo: 'Debe ser menor o igual a 99.' },
          { campo: 'goles_visitante', motivo: 'Debe ser un entero.' },
        ],
      });
    },
  });
  const outcome = await submitter.submit(INPUT);
  assert.equal(outcome.status, 'invalid-fields');
  assert.deepEqual(outcome.fields, { home: 'Debe ser menor o igual a 99.', away: 'Debe ser un entero.' });
  assert.equal(calls.refresh, 0);
  assert.deepEqual(mapValidationDetails([{ campo: 'otro', motivo: 'x' }]), {});
});

test('401 session errors are reported separately', async () => {
  const { submitter } = setup({
    save: async () => { throw new ApiError('http', { status: 401, codigo: 'SESION_EXPIRADA' }); },
  });
  assert.equal((await submitter.submit(INPUT)).status, 'session-invalid');
});
