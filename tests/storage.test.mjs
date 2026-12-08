import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_DEFAULTS,
  exportSessionsBackupJson,
  isRegisteredProvider,
  loadWebConfig,
  mergeRestoredSessions,
  mergeSyncedModels,
  normalizeWebConfig,
  parseSessionsBackupJson,
  recordRecentModel,
  removeCustomProvider,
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

test('removing custom provider purges its synced, recent, and hidden models and resets default', () => {
  const initial = normalizeWebConfig({
    default_provider: 'sumopod',
    providers: {
      gemini: { api_key: 'AIza-active', model: 'gemini-2.5-flash' },
    },
    custom_providers: {
      sumopod: {
        name: 'sumopod',
        base_url: 'https://ai.sumopod.com/v1',
        api_key: 'sk-sumo',
        model: 'gpt-4o-mini',
      },
    },
    synced_models: {
      sumopod: ['gpt-4o-mini', 'claude-3-7-sonnet'],
      gemini: ['gemini-2.5-flash'],
    },
    recent_models: [
      { provider_id: 'sumopod', model_id: 'gpt-4o-mini' },
      { provider_id: 'gemini', model_id: 'gemini-2.5-flash' },
    ],
    hidden_models: [{ provider_id: 'sumopod', model_id: 'gpt-4o-mini' }],
  });

  const cleaned = removeCustomProvider(initial, 'sumopod');
  assert.equal(cleaned.custom_providers.sumopod, undefined);
  assert.equal(cleaned.synced_models.sumopod, undefined);
  assert.deepEqual(cleaned.synced_models.gemini, ['gemini-2.5-flash']);
  assert.deepEqual(cleaned.recent_models, [
    { provider_id: 'gemini', model_id: 'gemini-2.5-flash' },
  ]);
  assert.deepEqual(cleaned.hidden_models, []);
  assert.equal(cleaned.default_provider, 'gemini');
  assert.equal(isRegisteredProvider(cleaned, 'sumopod'), false);

  // Also ensure normalizeWebConfig strips orphaned models left over from older versions
  const legacyOrphaned = normalizeWebConfig({
    default_provider: 'deleted-ep',
    synced_models: { 'deleted-ep': ['ghost-model'], groq: ['llama-3.3-70b-versatile'] },
    recent_models: [{ provider_id: 'deleted-ep', model_id: 'ghost-model' }],
  });
  assert.equal(legacyOrphaned.synced_models['deleted-ep'], undefined);
  assert.deepEqual(legacyOrphaned.recent_models, []);
  assert.equal(legacyOrphaned.default_provider, 'groq');
});

test('persists custom system_prompt/temperature and round-trips JSON session backup', () => {
  const cfg = normalizeWebConfig({
    system_prompt: '  Jawab ringkas dalam poin teknis.  ',
    temperature: 0.45,
  });
  assert.equal(cfg.system_prompt, 'Jawab ringkas dalam poin teknis.');
  assert.equal(cfg.temperature, 0.45);
  assert.equal(normalizeWebConfig({ temperature: 9.9 }).temperature, null);

  const backupJson = exportSessionsBackupJson([
    {
      id: 's-1',
      name: 'Arsitektur Rust',
      provider: 'groq',
      pinned: true,
      createdAt: '2026-12-08T10:00:00Z',
      messages: [
        { id: 'm1', role: 'user', content: 'Halo' },
        { id: 'm2', role: 'assistant', content: 'Halo juga!' },
      ],
    },
  ]);
  const parsed = parseSessionsBackupJson(backupJson);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].pinned, true);
  assert.equal(parsed[0].messages.length, 2);

  const merged = mergeRestoredSessions(
    [{ id: 's-2', name: 'Existing', pinned: false, messages: [] }],
    parsed
  );
  assert.deepEqual(
    merged.map((s) => s.id),
    ['s-1', 's-2']
  );
  assert.throws(() => parseSessionsBackupJson('{not json}'));
});
