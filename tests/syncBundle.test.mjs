import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptBundle,
  encryptBundle,
  encryptCompactQrBundle,
  exportPayloadFromConfig,
  mergePayloadIntoConfig,
} from '../src/core/syncBundle.js';

const GOLDEN_CLI_VECTOR =
  'lontar1.AAECAwQFBgcICQoLDA0ODw.EBESExQVFhcYGRob.jku98diZ9a6DNLCX2j4OzvKK-Yz3OW95nH4hUDIJGtCJ_ztYoKKvPGh3vaaOcEFejG20z5jA43EIgg_NxBCSqbO-6CUnS5nF-9g769oVHeIInlJMLhvJT1bHBTF18g6GimlSjM1WvAI-L6iw3r5OGL8wKomU1mvAfwf36CUQYaLzY6RZp4eDL-IsXpqKGJcWhC2OrwqByMbQSy-JLg-C-S9IKrseBymaNzTKZXdxbRsl1eT-tDR3J4wJ6J7nN00bATemm6VPJGHw6e8ytI7do7HRdMLd8jrcqlvCR7BFjRTPxH4VAYPJWDcYEAGcxe3xh7I2vjmgKUEtQ2-3orNaSy6Y599hJdgZzEwWmq6FlNnKTd6BpwM8338p_KtZmrL50tQbtSEnyx5BE9SyI9LeRHw46xG2HT9jpNvtWLjzLV_lisQeDe1cJCDQuUCzEvYKkC3JUxpdQDKyLelupPi_Seh8fY1y9G4';

test('decrypts exact CLI golden vector via WebCrypto PBKDF2 + AES-256-GCM', async () => {
  const payload = await decryptBundle(`  \n${GOLDEN_CLI_VECTOR}\r\n  `, 'lontar2026');
  assert.equal(payload.v, 1);
  assert.equal(payload.default_provider, 'groq');
  assert.equal(payload.providers.groq.api_key, 'gsk-vector-1234');
  assert.equal(payload.providers.groq.model, 'llama-3.3-70b-versatile');
  assert.equal(payload.recent_models[0].provider_id, 'groq');
});

test('rejects short PIN, wrong PIN, malformed bundle, and oversized input', async () => {
  await assert.rejects(() => decryptBundle(GOLDEN_CLI_VECTOR, 'wrong'), /PIN salah/i);
  await assert.rejects(() => decryptBundle(GOLDEN_CLI_VECTOR, '123'), /minimal 4/i);
  await assert.rejects(() => decryptBundle('invalid.a.b.c', 'lontar2026'), /tidak valid/i);
  await assert.rejects(() => decryptBundle('x'.repeat(1_100_000), 'lontar2026'), /melebihi/i);
});

test('web export filters unconfigured built-ins and merge preserves existing models', async () => {
  const webCfg = {
    default_provider: 'gemini',
    providers: {
      gemini: { api_key: 'AIza-web', model: 'gemini-3.5-flash-lite', base_url: null },
      groq: { api_key: '', model: 'llama-3.3-70b-versatile', base_url: null },
      ollama: { api_key: null, model: 'llama3.2', base_url: 'http://localhost:11434' },
    },
    custom_providers: {
      huggingface: {
        name: 'huggingface',
        base_url: 'https://router.huggingface.co/v1',
        api_key: 'hf_web_999',
        model: 'Qwen/Qwen3-4B',
      },
    },
    recent_models: [{ provider_id: 'gemini', model_id: 'gemini-3.5-flash-lite' }],
    synced_models: {},
    hidden_models: [],
  };

  const payload = exportPayloadFromConfig(webCfg);
  assert.equal(payload.providers.groq.api_key, null);
  assert.equal(payload.providers.groq.model, null);
  assert.equal(payload.providers.gemini.api_key, 'AIza-web');

  const bundle = await encryptBundle(payload, '9876');
  assert.ok(bundle.startsWith('lontar1.'));

  const dec = await decryptBundle(bundle, '9876');
  const receiver = {
    default_provider: 'groq',
    providers: {
      groq: { api_key: 'gsk-existing', model: 'llama-3.1-8b-instant', base_url: null },
    },
    custom_providers: {},
    recent_models: [],
    synced_models: {},
    hidden_models: [],
  };

  const merged = mergePayloadIntoConfig(receiver, dec, false);
  assert.equal(merged.providers.groq.api_key, 'gsk-existing');
  assert.equal(merged.providers.groq.model, 'llama-3.1-8b-instant');
  assert.equal(merged.providers.gemini.api_key, 'AIza-web');
  assert.equal(merged.default_provider, 'gemini');
  assert.equal(merged.custom_providers.huggingface.api_key, 'hf_web_999');
});

test('merge unions hidden_models without duplicates', () => {
  const receiver = {
    default_provider: 'groq',
    providers: {},
    custom_providers: {},
    recent_models: [],
    synced_models: {},
    hidden_models: [{ provider_id: 'gemini', model_id: 'gemini-2.0-flash' }],
  };
  const payload = {
    v: 1,
    default_provider: 'groq',
    providers: {},
    custom_providers: {},
    recent_models: [],
    synced_models: {},
    hidden_models: [
      { provider_id: 'google', model_id: 'Gemini-2.0-Flash' },
      { provider_id: 'groq', model_id: 'llama-3.1-8b-instant' },
    ],
  };
  const merged = mergePayloadIntoConfig(receiver, payload, false);
  assert.deepEqual(merged.hidden_models, [
    { provider_id: 'gemini', model_id: 'gemini-2.0-flash' },
    { provider_id: 'groq', model_id: 'llama-3.1-8b-instant' },
  ]);
});

test('compact QR bundle lontar1z compresses payload and roundtrips cleanly', async () => {
  const cfg = {
    default_provider: 'openrouter',
    providers: {
      openrouter: { api_key: 'sk-or-test-12345', model: 'meta/llama-3.3-70b', base_url: null },
    },
    custom_providers: {
      apinex: {
        name: 'apinex',
        base_url: 'https://api.example.com/v1',
        api_key: 'sk-custom-key',
        model: 'deepseek-v4-flash',
      },
    },
    synced_models: {
      openrouter: Array.from({ length: 120 }, (_, i) => `vendor/model-long-${i}`),
    },
  };
  const full = await encryptBundle(exportPayloadFromConfig(cfg, 'web'), '2468');
  const compact = await encryptCompactQrBundle(cfg, '2468', 'web');
  assert.ok(compact.startsWith('lontar1z.'));
  assert.ok(compact.length < full.length);

  const decoded = await decryptBundle(compact, '2468');
  assert.equal(decoded.default_provider, 'openrouter');
  assert.equal(decoded.providers.openrouter.api_key, 'sk-or-test-12345');
  assert.equal(decoded.custom_providers.apinex.api_key, 'sk-custom-key');
});
