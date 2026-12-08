import test from 'node:test';
import assert from 'node:assert/strict';
import { readCrootEnvelope, writeCrootEnvelope } from '../src/lib/croot.js';

test('writeCrootEnvelope matches crootjs storage wrapper and readCrootEnvelope unwraps it', () => {
  const payload = { v: 2, default_provider: 'groq', providers: { groq: { api_key: 'sk-test' } } };
  const raw = writeCrootEnvelope(payload);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.expiresAt, null);
  assert.deepEqual(parsed.value, payload);

  const decoded = readCrootEnvelope(raw);
  assert.equal(decoded.expired, false);
  assert.deepEqual(decoded.value, payload);
});

test('readCrootEnvelope handles legacy plain JSON and expired entries cleanly', () => {
  const plain = readCrootEnvelope(JSON.stringify({ v: 2, default_provider: 'gemini' }));
  assert.equal(plain.expired, false);
  assert.equal(plain.value.default_provider, 'gemini');

  const expired = readCrootEnvelope(JSON.stringify({ value: { ok: true }, expiresAt: Date.now() - 5000 }));
  assert.equal(expired.expired, true);
  assert.equal(expired.value, null);
});
