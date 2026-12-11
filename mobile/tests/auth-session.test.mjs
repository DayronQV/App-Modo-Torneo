import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError } from '../src/data/remote/errors.ts';
import {
  hasErrors, INVALID_CREDENTIALS_MESSAGE, loginErrorToForm, validateLogin,
} from '../src/features/auth/loginForm.ts';
import {
  createMemoryStorage, homeRoute, isOrganizer, isSessionActive, roleLabel, toSession,
} from '../src/features/auth/session.ts';

const response = (rol) => ({
  token: 'fake-token',
  tipo_token: 'Bearer',
  sesion: {
    usuario: { id: '00000000-0000-4000-8000-000000000001', nombre: 'Ana', correo: 'ana@example.com', rol },
    expira_en: '2026-12-17T15:00:00Z',
    acceso_offline_hasta: '2026-12-12T15:00:00Z',
  },
});
const now = Date.parse('2026-12-11T15:00:00Z');

test('toSession keeps token, identity, role and both expiries', () => {
  const session = toSession(response('organizador'));
  assert.equal(session.token, 'fake-token');
  assert.equal(session.user.id, '00000000-0000-4000-8000-000000000001');
  assert.equal(session.user.rol, 'organizador');
  assert.equal(session.expiresAt, Date.parse('2026-12-17T15:00:00Z'));
  assert.equal(session.offlineUntil, Date.parse('2026-12-12T15:00:00Z'));
});

test('role checks: only organizador is organizer', () => {
  assert.equal(isOrganizer(toSession(response('organizador'))), true);
  assert.equal(isOrganizer(toSession(response('participante'))), false);
  assert.equal(isOrganizer(null), false);
  assert.equal(roleLabel('organizador'), 'Organizador');
  assert.equal(roleLabel('participante'), 'Participante');
});

test('session expiry and home route', () => {
  const session = toSession(response('participante'));
  assert.equal(isSessionActive(session, now), true);
  assert.equal(isSessionActive(session, session.expiresAt), false);
  assert.equal(isSessionActive(null, now), false);
  assert.equal(homeRoute(session, now), '/torneos');
  assert.equal(homeRoute(null, now), '/iniciar-sesion');
  assert.equal(homeRoute(session, session.expiresAt + 1), '/iniciar-sesion');
});

test('memory storage saves and clears', async () => {
  const storage = createMemoryStorage();
  assert.equal(await storage.load(), null);
  const session = toSession(response('participante'));
  await storage.save(session);
  assert.equal(await storage.load(), session);
  await storage.clear();
  assert.equal(await storage.load(), null);
});

test('validateLogin flags empty and malformed values', () => {
  assert.deepEqual(validateLogin({ correo: 'ana@example.com', contrasena: 'x' }).fields, {});
  const empty = validateLogin({ correo: ' ', contrasena: '' });
  assert.ok(empty.fields.correo && empty.fields.contrasena);
  assert.ok(validateLogin({ correo: 'no-es-correo', contrasena: 'x' }).fields.correo);
  assert.equal(hasErrors(empty), true);
  assert.equal(hasErrors({ fields: {} }), false);
});

test('loginErrorToForm: wrong credentials use one general message', () => {
  const error = new ApiError('http', { status: 401, codigo: 'CREDENCIALES_INVALIDAS', mensaje: 'Credenciales incorrectas.' });
  assert.deepEqual(loginErrorToForm(error), { fields: {}, general: 'Credenciales incorrectas.' });
  const bare = new ApiError('http', { status: 401, codigo: 'CREDENCIALES_INVALIDAS' });
  assert.equal(loginErrorToForm(bare).general, INVALID_CREDENTIALS_MESSAGE);
});

test('loginErrorToForm: VALIDACION details land on their fields', () => {
  const error = new ApiError('http', {
    status: 422, codigo: 'VALIDACION', mensaje: 'Datos inválidos.',
    detalles: [{ campo: 'body.correo', motivo: 'Correo no válido.' }, { campo: 'contrasena', motivo: 'Requerida.' }],
  });
  assert.deepEqual(loginErrorToForm(error), { fields: { correo: 'Correo no válido.', contrasena: 'Requerida.' } });
  const unknown = new ApiError('http', { status: 422, codigo: 'VALIDACION', mensaje: 'Datos inválidos.', detalles: [{ campo: 'otro', motivo: 'x' }] });
  assert.equal(loginErrorToForm(unknown).general, 'Datos inválidos.');
});

test('loginErrorToForm: network, timeout and server errors use shared copy', () => {
  assert.match(loginErrorToForm(new ApiError('network')).general, /Sin conexión/);
  assert.match(loginErrorToForm(new ApiError('timeout')).general, /tardó demasiado/);
  assert.match(loginErrorToForm(new ApiError('unavailable', { status: 503 })).general, /no está disponible/);
  assert.equal(loginErrorToForm(new Error('boom')).general, 'Ocurrió un error inesperado.');
});
