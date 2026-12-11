import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSecureSessionStorage, SESSION_STORAGE_KEY } from '../src/features/auth/secureSessionStorage.ts';

const session = {
  token: 'fake-token',
  user: { id: 'u1', nombre: 'Ana', correo: 'ana@example.com', rol: 'organizador' },
  expiresAt: 2_000,
  offlineUntil: 1_500,
};

function fakeBackend(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => void data.set(key, value),
    deleteItem: async (key) => void data.delete(key),
  };
}

test('save then load returns the same session; clear removes it', async () => {
  const backend = fakeBackend();
  const storage = createSecureSessionStorage(backend);
  assert.equal(await storage.load(), null);
  await storage.save(session);
  assert.deepEqual(await storage.load(), session);
  assert.equal(backend.data.size, 1);
  await storage.clear();
  assert.equal(await storage.load(), null);
  assert.equal(backend.data.size, 0);
});

test('corrupt or incomplete content is discarded', async () => {
  for (const raw of ['not json', '{"token":"x"}', JSON.stringify({ ...session, expiresAt: 'soon' })]) {
    const backend = fakeBackend({ [SESSION_STORAGE_KEY]: raw });
    const storage = createSecureSessionStorage(backend);
    assert.equal(await storage.load(), null);
    assert.equal(backend.data.size, 0);
  }
});

test('a failing keystore read means no session', async () => {
  const storage = createSecureSessionStorage({
    getItem: async () => { throw new Error('keystore unavailable'); },
    setItem: async () => undefined,
    deleteItem: async () => undefined,
  });
  assert.equal(await storage.load(), null);
});
