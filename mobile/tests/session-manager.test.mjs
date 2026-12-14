import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ApiError } from '../src/data/remote/errors.ts';
import { checkOfflineAccess, classifyValidationError, refreshSession } from '../src/features/auth/offlinePolicy.ts';
import { createSessionManager } from '../src/features/auth/sessionManager.ts';
import { createMemoryStorage } from '../src/features/auth/session.ts';

const NOW = Date.parse('2026-12-11T15:00:00Z');
const HOUR = 3_600_000;
const user = (id) => ({ id, nombre: 'Ana', correo: 'ana@example.com', rol: 'organizador' });
const session = (over = {}) => ({
  token: 'fake-token-a', user: user('u1'),
  expiresAt: NOW + 24 * HOUR, offlineUntil: NOW + 12 * HOUR, ...over,
});
const response = (over = {}) => ({
  sesion: {
    usuario: user('u1'),
    expira_en: new Date(NOW + 24 * HOUR).toISOString(),
    acceso_offline_hasta: new Date(NOW + 48 * HOUR).toISOString(),
    ...over,
  },
});
const http401 = (codigo) => new ApiError('http', { status: 401, codigo, mensaje: 'x' });

// --- Policy ---

test('offline eligibility: every condition is required', () => {
  const ok = { session: session(), hasDownload: true, now: NOW };
  assert.deepEqual(checkOfflineAccess(ok), { allowed: true });
  assert.deepEqual(checkOfflineAccess({ ...ok, session: null }), { allowed: false, reason: 'no-session' });
  assert.deepEqual(checkOfflineAccess({ ...ok, session: session({ expiresAt: NOW }) }), { allowed: false, reason: 'session-expired' });
  assert.deepEqual(checkOfflineAccess({ ...ok, session: session({ offlineUntil: NOW - 1 }) }), { allowed: false, reason: 'offline-window-expired' });
  assert.deepEqual(checkOfflineAccess({ ...ok, hasDownload: false }), { allowed: false, reason: 'no-download' });
});

test('validation errors: only 401 with a session code invalidates', () => {
  assert.equal(classifyValidationError(http401('SESION_INVALIDA')), 'invalid');
  assert.equal(classifyValidationError(http401('SESION_EXPIRADA')), 'invalid');
  assert.equal(classifyValidationError(http401('CREDENCIALES_INVALIDAS')), 'keep');
  assert.equal(classifyValidationError(new ApiError('http', { status: 403, codigo: 'PERMISO_DENEGADO' })), 'keep');
  for (const kind of ['network', 'timeout', 'unavailable', 'invalid-response']) {
    assert.equal(classifyValidationError(new ApiError(kind)), 'keep');
  }
  assert.equal(classifyValidationError(new ApiError('cancelled')), 'cancelled');
  assert.equal(classifyValidationError(new Error('boom')), 'keep');
});

test('refreshSession updates deadlines, keeps the token, rejects another account', () => {
  const refreshed = refreshSession(session(), response());
  assert.equal(refreshed.token, 'fake-token-a');
  assert.equal(refreshed.offlineUntil, NOW + 48 * HOUR);
  assert.equal(refreshSession(session(), response({ usuario: user('u2') })), null);
});

// --- Manager ---

function setup({ stored = session(), downloaded = true, fetchSession, now = NOW } = {}) {
  const log = [];
  const storage = createMemoryStorage();
  if (stored) storage.save(stored);
  const realClear = storage.clear;
  storage.clear = () => { log.push('storage.clear'); return realClear(); };
  const calls = { fetch: [], revoke: [] };
  const manager = createSessionManager({
    storage,
    now: () => now,
    fetchSession: fetchSession ?? (async (token) => { calls.fetch.push(token); return response(); }),
    revokeSession: async (token) => { log.push('revoke'); calls.revoke.push(token); },
    hasDownload: async () => downloaded,
    purgeAccount: async (id) => { log.push(`purge:${id}`); },
    releaseAccount: () => { log.push('release'); },
  });
  return { manager, storage, log, calls };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('first initialization: no stored session means login online', async () => {
  const { manager, calls } = setup({ stored: null });
  assert.equal(await manager.restore(() => {}), null);
  assert.equal(calls.fetch.length, 0);
});

test('restore: eligible session opens immediately and refreshes offlineUntil', async () => {
  const { manager, storage } = setup();
  const changes = [];
  const restored = await manager.restore((s) => changes.push(s));
  assert.equal(restored.token, 'fake-token-a');
  await tick();
  assert.equal(changes.length, 1);
  assert.equal(changes[0].offlineUntil, NOW + 48 * HOUR);
  assert.equal((await storage.load()).offlineUntil, NOW + 48 * HOUR);
});

test('restore without network keeps the valid offline permission', async () => {
  for (const kind of ['network', 'timeout', 'unavailable']) {
    const { manager, storage } = setup({ fetchSession: async () => { throw new ApiError(kind); } });
    const changes = [];
    const restored = await manager.restore((s) => changes.push(s));
    await tick();
    assert.ok(restored, kind);
    assert.deepEqual(changes, [], kind);
    assert.ok(await storage.load(), kind);
  }
});

test('restore: 401 SESION_INVALIDA / SESION_EXPIRADA clears the session and blocks access', async () => {
  for (const codigo of ['SESION_INVALIDA', 'SESION_EXPIRADA']) {
    const { manager, storage, log } = setup({ fetchSession: async () => { throw http401(codigo); } });
    const changes = [];
    await manager.restore((s) => changes.push(s));
    await tick();
    assert.deepEqual(changes, [null]);
    assert.equal(await storage.load(), null);
    assert.ok(log.includes('release'));
    assert.equal(manager.current(), null);
  }
});

test('restore: expired session is dropped without any request', async () => {
  const { manager, storage, calls } = setup({ stored: session({ expiresAt: NOW - 1 }) });
  assert.equal(await manager.restore(() => {}), null);
  assert.equal(await storage.load(), null);
  assert.equal(calls.fetch.length, 0);
});

test('restore: no download or expired offline window needs a successful online validation', async () => {
  for (const setupArgs of [{ downloaded: false }, { stored: session({ offlineUntil: NOW - 1 }) }]) {
    const online = setup(setupArgs);
    const restored = await online.manager.restore(() => {});
    assert.ok(restored);
    assert.equal(restored.offlineUntil, NOW + 48 * HOUR);

    const offline = setup({ ...setupArgs, fetchSession: async () => { throw new ApiError('network'); } });
    assert.equal(await offline.manager.restore(() => {}), null);
    assert.equal(await offline.storage.load(), null);

    const rejected = setup({ ...setupArgs, fetchSession: async () => { throw http401('SESION_INVALIDA'); } });
    assert.equal(await rejected.manager.restore(() => {}), null);
  }
});

test('sign-out: local clear and purge happen before the network call, with the closing token', async () => {
  const { manager, storage, log, calls } = setup();
  await manager.restore(() => {});
  const result = manager.signOut();
  assert.equal(manager.current(), null); // synchronous invalidation
  await result.local;
  assert.equal(await storage.load(), null);
  await result.revoked;
  assert.deepEqual(log, ['storage.clear', 'purge:u1', 'revoke']);
  assert.deepEqual(calls.revoke, ['fake-token-a']);
});

test('sign-out offline completes locally even when revocation fails', async () => {
  const log = [];
  const storage = createMemoryStorage();
  storage.save(session());
  const manager = createSessionManager({
    storage, now: () => NOW,
    fetchSession: async () => { throw new ApiError('network'); },
    revokeSession: async () => { throw new ApiError('network'); },
    hasDownload: async () => true,
    purgeAccount: async (id) => { log.push(`purge:${id}`); },
    releaseAccount: () => {},
  });
  await manager.restore(() => {});
  const result = manager.signOut();
  await result.local;
  await result.revoked; // never rejects
  assert.equal(await storage.load(), null);
  assert.deepEqual(log, ['purge:u1']);
});

test('sign-out discards a pending validation response', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { manager, storage } = setup({ fetchSession: async () => { await gate; return response(); } });
  const changes = [];
  await manager.restore((s) => changes.push(s));
  const result = manager.signOut();
  await result.local;
  release();
  await tick();
  assert.deepEqual(changes, []);
  assert.equal(await storage.load(), null); // the late response did not write the session back
  assert.equal(manager.current(), null);
});

test('sign-out aborts the pending validation request', async () => {
  let aborted = false;
  const { manager } = setup({
    fetchSession: (_token, signal) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => { aborted = true; reject(new ApiError('cancelled')); });
    }),
  });
  await manager.restore(() => {});
  manager.signOut();
  await tick();
  assert.equal(aborted, true);
});

test('account switch purges the previous account and ignores its late responses', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { manager, storage, log } = setup({ fetchSession: async () => { await gate; return response(); } });
  const changes = [];
  await manager.restore((s) => changes.push(s));
  const other = session({ token: 'fake-token-b', user: user('u2') });
  await manager.signIn(other);
  assert.deepEqual(log, ['purge:u1']);
  release();
  await tick();
  assert.deepEqual(changes, []);
  assert.equal((await storage.load()).user.id, 'u2');
  assert.equal(manager.current().token, 'fake-token-b');
});

test('sign-out then sign-in revokes the old token, never the new one', async () => {
  const { manager, calls } = setup();
  await manager.restore(() => {});
  const result = manager.signOut();
  await manager.signIn(session({ token: 'fake-token-b', user: user('u2') }));
  await result.revoked;
  assert.deepEqual(calls.revoke, ['fake-token-a']);
});

test('expire drops credentials but keeps the downloaded copy', async () => {
  const { manager, storage, log } = setup();
  const restored = await manager.restore(() => {});
  await manager.expire(restored);
  assert.equal(await storage.load(), null);
  assert.ok(!log.some((entry) => entry.startsWith('purge')));
  assert.ok(log.includes('release'));
});

test('validateActive refreshes deadlines on 200, drops on 401 and keeps session on network error', async () => {
  const ok = setup();
  await ok.manager.restore(() => {});
  const changes = [];
  const valid = await ok.manager.validateActive((s) => changes.push(s));
  assert.equal(valid.status, 'valid');
  assert.equal(valid.session.offlineUntil, NOW + 48 * HOUR);
  assert.equal(changes.length, 1);

  const offline = setup({ fetchSession: async () => { throw new ApiError('network'); } });
  await offline.manager.restore(() => {});
  const unreachable = await offline.manager.validateActive(() => {});
  assert.equal(unreachable.status, 'unreachable');
  assert.ok(offline.manager.current());

  const rejected = setup({ stored: null, fetchSession: async () => { throw http401('SESION_EXPIRADA'); } });
  await rejected.manager.signIn(session());
  const dropChanges = [];
  const invalid = await rejected.manager.validateActive((s) => dropChanges.push(s));
  assert.equal(invalid.status, 'invalid');
  assert.equal(rejected.manager.current(), null);
  assert.deepEqual(dropChanges, [null]);
});

test('invalidateIfUnauthorized clears session only for 401 session errors', async () => {
  const { manager, storage } = setup();
  await manager.restore(() => {});
  const changes = [];
  assert.equal(await manager.invalidateIfUnauthorized(new ApiError('unavailable'), (s) => changes.push(s)), false);
  assert.ok(manager.current());
  assert.equal(await manager.invalidateIfUnauthorized(http401('SESION_INVALIDA'), (s) => changes.push(s)), true);
  assert.equal(manager.current(), null);
  assert.equal(await storage.load(), null);
  assert.deepEqual(changes, [null]);
});
