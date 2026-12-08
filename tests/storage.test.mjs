import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_DEFAULTS,
  loadWebConfig,
  mergeSyncedModels,
  normalizeWebConfig,
  recordRecentModel,
  resolveProviderEndpointUrl,
  saveWebConfig,
  sortSessionsWithPins,
} from '../src/core/storage.js';
import { LANGUAGES, getAiReplyDirective, normalizeLanguageCode } from '../src/core/i18n.js';

test('migrates legacy lontar_config keys and normalizes ollama /v1', () => {
  const legacy = {
    provider: 'gemini',
    gemini_key: 'AIza-old-key',
    groq_key: 'gsk-old-key',
    openai_key: '',
    anthropic_key: 'sk-ant-old',
    ollama_url: 'http://localhost:11434',
  };

  const migrated = normalizeWebConfig(legacy);
  assert.equal(migrated.default_provider, 'gemini');
  assert.equal(migrated.providers.gemini.api_key, 'AIza-old-key');
  assert.equal(migrated.providers.groq.api_key, 'gsk-old-key');
  assert.equal(migrated.providers.anthropic.api_key, 'sk-ant-old');
  assert.equal(migrated.providers.ollama.base_url, 'http://localhost:11434/v1');
  assert.equal(migrated.providers.openai.model, BUILTIN_DEFAULTS.openai.model);
});

test('loadWebConfig reads v2 or legacy cleanly and recordRecentModel places active first', () => {
  const store = new Map();
  store.set(
    'lontar_config',
    JSON.stringify({ provider: 'groq', groq_key: 'gsk-123', ollama_url: 'http://127.0.0.1:11434' })
  );

  const getLocal = (k) => (store.has(k) ? JSON.parse(store.get(k)) : null);
  const setLocal = (k, v) => store.set(k, JSON.stringify(v));

  let cfg = loadWebConfig(getLocal);
  assert.equal(cfg.default_provider, 'groq');
  assert.equal(cfg.providers.groq.api_key, 'gsk-123');
  assert.equal(cfg.providers.ollama.base_url, 'http://127.0.0.1:11434/v1');

  cfg = recordRecentModel(cfg, 'gemini', 'gemini-2.5-flash');
  cfg = recordRecentModel(cfg, 'groq', 'llama-3.3-70b-versatile');
  saveWebConfig(cfg, setLocal);

  const reloaded = loadWebConfig(getLocal);
  assert.equal(reloaded.recent_models[0].provider_id, 'groq');
  assert.equal(reloaded.recent_models[1].provider_id, 'gemini');
});

test('persists 12-language settings, auto_failover flag, and synced_models dedup', () => {
  assert.equal(LANGUAGES.length, 12);
  assert.equal(normalizeLanguageCode('japanese'), 'ja');
  assert.ok(getAiReplyDirective('ko').includes('한국어'));

  const cfg = normalizeWebConfig({ language: 'ja', auto_failover: false });
  assert.equal(cfg.language, 'ja');
  assert.equal(cfg.auto_failover, false);

  const merged = mergeSyncedModels(cfg, 'google', ['gemini-2.5-flash', 'GEMINI-2.5-FLASH', 'gemini-2.5-pro']);
  assert.deepEqual(merged.synced_models.gemini, ['gemini-2.5-flash', 'gemini-2.5-pro']);
});

test('resolves custom provider endpoints and keeps pinned sessions first', () => {
  const cfg = normalizeWebConfig({
    providers: {
      groq: { api_key: 'gsk-1', base_url: 'https://proxy.example.com/v1/chat/completions' },
    },
  });
  assert.equal(resolveProviderEndpointUrl('groq', cfg), 'https://proxy.example.com/v1');
  assert.equal(resolveProviderEndpointUrl('gemini', cfg), BUILTIN_DEFAULTS.gemini.base_url);

  const sorted = sortSessionsWithPins([
    { id: 's1', pinned: false },
    { id: 's2', pinned: true },
    { id: 's3', pinned: false },
    { id: 's4', pinned: true },
  ]);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ['s2', 's4', 's1', 's3']
  );
});
