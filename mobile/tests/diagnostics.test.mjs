import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError } from '../src/data/remote/errors.ts';
import { createConnectivityMonitor, resolveDeviceOnline } from '../src/features/diagnostics/connectivity.ts';
import { classifyApiError } from '../src/features/diagnostics/errorPolicy.ts';
import { createDiagnosticLogger, sanitizeDiagnosticText } from '../src/features/diagnostics/logger.ts';

test('distinguishes Sin Internet from Servidor no disponible and Respuesta inesperada', () => {
  // Device offline (airplane mode) + network failure -> Sin Internet
  const offline = classifyApiError(new ApiError('network'), { deviceOnline: false });
  assert.equal(offline.category, 'no-internet');
  assert.equal(offline.title, 'Sin Internet');
  assert.equal(offline.isOutage, true);
  assert.equal(offline.preserveLocalData, true);
  assert.equal(offline.clearSession, false);
  assert.equal(offline.retryable, true);

  // Device online (Wi-Fi/4G active) + FastAPI stopped -> Servidor no disponible
  const backendDown = classifyApiError(new ApiError('network'), { deviceOnline: true });
  assert.equal(backendDown.category, 'server-unavailable');
  assert.equal(backendDown.title, 'Servidor no disponible');
  assert.equal(backendDown.isOutage, true);
  assert.equal(backendDown.preserveLocalData, true);
  assert.equal(backendDown.clearSession, false);

  // Timeout (8s) -> Servidor no disponible
  const timeout = classifyApiError(new ApiError('timeout'), { deviceOnline: true });
  assert.equal(timeout.category, 'server-unavailable');
  assert.equal(timeout.code, 'TIEMPO_AGOTADO');
  assert.equal(timeout.clearSession, false);

  // 500 / 503 -> Servidor no disponible (never invalid session)
  for (const [status, codigo] of [[500, 'ERROR_INTERNO'], [503, 'SERVICIO_NO_DISPONIBLE']]) {
    const serverErr = classifyApiError(new ApiError('unavailable', { status, codigo }));
    assert.equal(serverErr.category, 'server-unavailable');
    assert.equal(serverErr.status, status);
    assert.equal(serverErr.code, codigo);
    assert.equal(serverErr.clearSession, false);
    assert.equal(serverErr.preserveLocalData, true);
  }

  // Malformed body -> Respuesta inesperada
  const invalid = classifyApiError(new ApiError('invalid-response'));
  assert.equal(invalid.category, 'invalid-response');
  assert.equal(invalid.title, 'Respuesta inesperada');
  assert.equal(invalid.preserveLocalData, true);
  assert.equal(invalid.clearSession, false);
});

test('maps 401, 403, 404, 409 and 422 per issue #1 contract table', () => {
  const creds = classifyApiError(new ApiError('http', { status: 401, codigo: 'CREDENCIALES_INVALIDAS' }));
  assert.equal(creds.category, 'invalid-credentials');
  assert.equal(creds.clearSession, false);
  assert.equal(creds.isOutage, false);

  for (const codigo of ['SESION_INVALIDA', 'SESION_EXPIRADA']) {
    const sessionErr = classifyApiError(new ApiError('http', { status: 401, codigo }));
    assert.equal(sessionErr.category, 'session-invalid');
    assert.equal(sessionErr.clearSession, true);
    assert.equal(sessionErr.isOutage, false);
  }

  const forbidden = classifyApiError(new ApiError('http', { status: 403, codigo: 'PERMISO_DENEGADO' }));
  assert.equal(forbidden.category, 'forbidden');
  assert.equal(forbidden.clearSession, false);
  assert.equal(forbidden.isOutage, false);

  const notFound = classifyApiError(new ApiError('http', { status: 404, codigo: 'TORNEO_NO_ENCONTRADO' }));
  assert.equal(notFound.category, 'not-found');
  assert.equal(notFound.preserveLocalData, false);
  assert.equal(notFound.isOutage, false);

  const conflict = classifyApiError(new ApiError('http', { status: 409, codigo: 'CONFLICTO_VERSION' }));
  assert.equal(conflict.category, 'version-conflict');
  assert.equal(conflict.isOutage, false);
  assert.equal(conflict.retryable, true);

  const validation = classifyApiError(new ApiError('http', {
    status: 422,
    codigo: 'VALIDACION',
    mensaje: 'Corrige los datos.',
    detalles: [{ campo: 'goles_local', motivo: 'Entero entre 0 y 99.' }],
  }));
  assert.equal(validation.category, 'validation');
  assert.equal(validation.isOutage, false);
  assert.equal(validation.clearSession, false);
  assert.equal(validation.detalles.length, 1);
  assert.equal(validation.detalles[0].campo, 'goles_local');
});

test('connectivity monitor tracks airplane mode, backend outage with active Internet and recovery', async () => {
  const logger = createDiagnosticLogger();
  let networkSnapshot = { isConnected: false, isInternetReachable: false };
  const monitor = createConnectivityMonitor({
    logger,
    readNetworkState: async () => networkSnapshot,
  });

  // P03: Airplane mode ON
  monitor.applyNetworkSnapshot(networkSnapshot);
  assert.equal(monitor.getState().deviceOnline, false);
  assert.equal(monitor.getState().serviceState, 'no-internet');

  const offlineErr = await monitor.reportFailure('GET /snapshot', new ApiError('network'), 45);
  assert.equal(offlineErr.category, 'no-internet');
  assert.equal(monitor.getState().serviceState, 'no-internet');

  // P09: Internet restored, but FastAPI is stopped
  networkSnapshot = { isConnected: true, isInternetReachable: true };
  monitor.applyNetworkSnapshot(networkSnapshot);
  assert.equal(monitor.getState().deviceOnline, true);

  const backendErr = await monitor.reportFailure('GET /snapshot', new ApiError('network'), 120);
  assert.equal(backendErr.category, 'server-unavailable');
  assert.equal(monitor.getState().serviceState, 'server-unavailable');
  assert.equal(monitor.getState().lastErrorTitle, 'Servidor no disponible');

  // Validation error (422) proves server responded; does not keep backend marked unavailable
  const valErr = await monitor.reportFailure('PUT /resultado', new ApiError('http', {
    status: 422, codigo: 'VALIDACION',
  }), 35);
  assert.equal(valErr.category, 'validation');
  assert.equal(monitor.getState().serviceState, 'ok');

  // Simulate 503 then full P10 recovery
  await monitor.reportFailure('GET /health', new ApiError('unavailable', {
    status: 503, codigo: 'SERVICIO_NO_DISPONIBLE',
  }), 80);
  assert.equal(monitor.getState().serviceState, 'server-unavailable');

  monitor.reportSuccess('GET /health', 25);
  assert.equal(monitor.getState().serviceState, 'ok');

  const types = logger.list().map((entry) => entry.type);
  assert.ok(types.includes('connectivity'));
  assert.ok(types.includes('http'));
  assert.ok(types.includes('recovery'));
});

test('diagnostic logger sanitizes tokens, passwords and emails and caps entries', () => {
  const redacted = sanitizeDiagnosticText(
    'Authorization: Bearer abc.DEF_123 token=secret99 contrasena=miClave123 correo=organizador@example.com',
  );
  assert.ok(redacted);
  assert.ok(!redacted.includes('abc.DEF_123'));
  assert.ok(!redacted.includes('secret99'));
  assert.ok(!redacted.includes('miClave123'));
  assert.ok(!redacted.includes('organizador@example.com'));
  assert.ok(redacted.includes('[redacted]'));
  assert.ok(redacted.includes('[correo-oculto]'));

  const logger = createDiagnosticLogger({ maxEntries: 3 });
  for (let i = 1; i <= 5; i++) {
    logger.record({ type: 'local-read', action: `query-${i}`, outcome: 'ok', durationMs: i * 10 });
  }
  assert.equal(logger.list().length, 3);
  assert.equal(logger.list()[0].action, 'query-5');

  logger.clear();
  assert.equal(logger.list().length, 0);
});

test('resolveDeviceOnline handles unknown and explicit connectivity states', () => {
  assert.equal(resolveDeviceOnline({ isConnected: false, isInternetReachable: false }), false);
  assert.equal(resolveDeviceOnline({ isConnected: true, isInternetReachable: false }), false);
  assert.equal(resolveDeviceOnline({ isConnected: true, isInternetReachable: true }), true);
  assert.equal(resolveDeviceOnline({ isConnected: true, isInternetReachable: null }), true);
  assert.equal(resolveDeviceOnline({ isConnected: null, isInternetReachable: null }), null);
});
