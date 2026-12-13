import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import {
  clearAuthSession, passwordSession, readAuthSession, saveAuthSession, saveFirebaseSessionToken,
} from './sessionStorage.js';

const user = { id: 12, name: 'Pitor Shopper', email: 'shopper@example.test' };
const passwordToken = (expiresAt) => `test.${Buffer.from(JSON.stringify({ user_id: user.id, exp: expiresAt })).toString('base64url')}.test`;
const validToken = () => passwordToken(Date.now() / 1000 + 600);

beforeEach(() => {
  const entries = new Map();
  globalThis.localStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
  clearAuthSession();
});

test('restores and migrates a legacy password session', () => {
  localStorage.setItem('pitor_user', JSON.stringify(user));
  localStorage.setItem('pitor_token', validToken());
  const session = readAuthSession();
  assert.equal(session.uid, 'pitor:12');
  assert.equal(session.provider, 'password');
  assert.equal(session.displayName, user.name);

  saveAuthSession(session);
  assert.deepEqual(JSON.parse(localStorage.getItem('pitor_auth_user')), session);
  assert.equal(localStorage.getItem('pitor_token'), null);
  assert.deepEqual(readAuthSession(), session);
});

test('rejects expired password credentials and legacy Google credentials as password sessions', () => {
  saveAuthSession(passwordSession(user, passwordToken(Date.now() / 1000 - 60)));
  assert.equal(readAuthSession(), null);

  clearAuthSession();
  localStorage.setItem('pitor_user', JSON.stringify({ ...user, uid: 'firebase-user' }));
  localStorage.setItem('pitor_token', validToken());
  assert.equal(readAuthSession(), null);
});

test('updates the cached Firebase token only for the matching Google account', () => {
  const google = { uid: 'firebase-user', email: user.email, displayName: user.name, photoURL: null, provider: 'google', token: null };
  saveAuthSession(google);
  saveFirebaseSessionToken('another-account', 'other-token');
  assert.deepEqual(readAuthSession(), google);
  saveFirebaseSessionToken(google.uid, 'firebase-id-token');
  assert.deepEqual(readAuthSession(), { ...google, token: 'firebase-id-token' });

  const password = passwordSession(user, validToken());
  saveAuthSession(password);
  saveFirebaseSessionToken(google.uid, 'stale-firebase-id-token');
  assert.deepEqual(readAuthSession(), password);
});

test('restores a saved Firebase provider profile as Google', () => {
  const session = { uid: 'firebase-user', email: user.email, displayName: user.name, provider: 'firebase', token: 'firebase-id-token' };
  localStorage.setItem('pitor_auth_user', JSON.stringify(session));
  assert.deepEqual(readAuthSession(), { ...session, provider: 'google' });
});

test('keeps a signed-in session in memory when storage cannot be written', () => {
  localStorage.setItem = () => { throw new Error('Storage is unavailable'); };
  const session = passwordSession(user, validToken());
  saveAuthSession(session);
  assert.deepEqual(readAuthSession(), session);
  clearAuthSession();
  assert.equal(readAuthSession(), null);
});
