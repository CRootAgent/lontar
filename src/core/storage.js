import { normalizeLanguageCode } from './i18n.js';

export const BUILTIN_DEFAULTS = {
  groq: {
    id: 'groq',
    label: 'Groq Cloud',
    model: 'llama-3.3-70b-versatile',
    base_url: 'https://api.groq.com/openai/v1',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    model: 'gemini-3.5-flash-lite',
    base_url: 'https://generativelanguage.googleapis.com',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    base_url: 'https://openrouter.ai/api/v1',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    model: 'deepseek-flash',
    base_url: 'https://api.deepseek.com',
  },
  github: {
    id: 'github',
    label: 'GitHub Models',
    model: 'gpt-4o-mini',
    base_url: 'https://models.inference.ai.azure.com',
  },
  sambanova: {
    id: 'sambanova',
    label: 'SambaNova',
    model: 'Meta-Llama-3.3-70B-Instruct',
    base_url: 'https://api.sambanova.ai/v1',
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral AI',
    model: 'mistral-nemo',
    base_url: 'https://api.mistral.ai/v1',
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama Lokal',
    model: 'llama3.2',
    base_url: 'http://localhost:11434/v1',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    model: 'gpt-4o-mini',
    base_url: 'https://api.openai.com/v1',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    model: 'claude-3-5-sonnet-20241022',
    base_url: 'https://api.anthropic.com',
  },
};

export const CONFIG_V2_KEY = 'lontar_config_v2';
export const CONFIG_LEGACY_KEY = 'lontar_config';

export function canonicalProviderName(provider) {
  const raw = String(provider || '').trim().toLowerCase();
  if (raw === 'google') return 'gemini';
  if (raw === 'samba') return 'sambanova';
  if (raw === 'claude') return 'anthropic';
  if (raw === 'zai' || raw === 'zhipu' || raw === 'bigmodel') return 'z.ai';
  if (raw === 'hf') return 'huggingface';
  if (raw === 'nim') return 'nvidia';
  if (raw === 'kimi') return 'moonshot';
  if (raw === 'grok') return 'xai';
  return raw;
}

export function normalizeOllamaUrl(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return BUILTIN_DEFAULTS.ollama.base_url;
  return trimmed.toLowerCase().endsWith('/v1') ? trimmed : `${trimmed}/v1`;
}

export function normalizeCustomBaseUrl(raw) {
  let cleaned = String(raw || '').trim().replace(/\/+$/, '');
  for (const suffix of ['/chat/completions', '/completions', '/models']) {
    if (cleaned.toLowerCase().endsWith(suffix)) {
      cleaned = cleaned.slice(0, -suffix.length).replace(/\/+$/, '');
    }
  }
  return cleaned;
}

export function createEmptyWebConfig() {
  const providers = {};
  for (const [id, def] of Object.entries(BUILTIN_DEFAULTS)) {
    providers[id] = {
      api_key: null,
      model: def.model,
      base_url: id === 'ollama' ? def.base_url : null,
    };
  }
  return {
    v: 2,
    default_provider: 'groq',
    mode: 'build',
    providers,
    custom_providers: {},
    exa_api_key: null,
    recent_models: [],
    synced_models: {},
    hidden_models: [],
    language: 'id',
    auto_failover: true,
    system_prompt: '',
    temperature: null,
  };
}

export function isRegisteredProvider(config, providerId) {
  const canon = canonicalProviderName(providerId);
  if (!canon) return false;
  return Boolean(BUILTIN_DEFAULTS[canon] || config?.custom_providers?.[canon]);
}

function getHiddenModelProviderId(entry) {
  if (!entry) return '';
  if (typeof entry === 'object') {
    return canonicalProviderName(entry.provider_id || entry.providerId);
  }
  const raw = String(entry).trim();
  if (raw.includes('::')) return canonicalProviderName(raw.split('::')[0]);
  return '';
}

function pickFallbackProvider(cfg) {
  for (const id of Object.keys(BUILTIN_DEFAULTS)) {
    if (cfg.providers[id]?.api_key) return id;
  }
  const firstCustom = Object.keys(cfg.custom_providers || {})[0];
  if (firstCustom) return firstCustom;
  return 'groq';
}

export function removeCustomProvider(config, providerName) {
  const canon = canonicalProviderName(providerName);
  if (!canon) return normalizeWebConfig(config);

  const nextCustom = { ...(config?.custom_providers || {}) };
  for (const key of Object.keys(nextCustom)) {
    if (canonicalProviderName(key) === canon) {
      delete nextCustom[key];
    }
  }

  const nextSynced = { ...(config?.synced_models || {}) };
  for (const key of Object.keys(nextSynced)) {
    if (canonicalProviderName(key) === canon) {
      delete nextSynced[key];
    }
  }

  const nextRecent = (config?.recent_models || []).filter(
    (item) => canonicalProviderName(item?.provider_id) !== canon
  );
  const nextHidden = (config?.hidden_models || []).filter(
    (item) => getHiddenModelProviderId(item) !== canon
  );

  const nextDefault =
    canonicalProviderName(config?.default_provider) === canon
      ? pickFallbackProvider({ ...config, custom_providers: nextCustom })
      : canonicalProviderName(config?.default_provider);

  return normalizeWebConfig({
    ...config,
    default_provider: nextDefault,
    custom_providers: nextCustom,
    synced_models: nextSynced,
    recent_models: nextRecent,
    hidden_models: nextHidden,
  });
}

export function normalizeWebConfig(raw) {
  const cfg = createEmptyWebConfig();
  if (!raw || typeof raw !== 'object') return cfg;

  // Migrate legacy schema from CRootAgent v0.1 web prototype
  if ('gemini_key' in raw || 'groq_key' in raw || 'ollama_url' in raw || 'provider' in raw) {
    cfg.default_provider = canonicalProviderName(raw.provider || 'groq') || 'groq';
    if (raw.gemini_key) cfg.providers.gemini.api_key = String(raw.gemini_key).trim() || null;
    if (raw.groq_key) cfg.providers.groq.api_key = String(raw.groq_key).trim() || null;
    if (raw.openai_key) cfg.providers.openai.api_key = String(raw.openai_key).trim() || null;
    if (raw.anthropic_key) cfg.providers.anthropic.api_key = String(raw.anthropic_key).trim() || null;
    if (raw.ollama_url) {
      cfg.providers.ollama.base_url = normalizeOllamaUrl(raw.ollama_url);
    }
    return cfg;
  }

  if (raw.default_provider) {
    cfg.default_provider = canonicalProviderName(raw.default_provider) || 'groq';
  }
  if (raw.mode && ['build', 'plan', 'study'].includes(raw.mode)) {
    cfg.mode = raw.mode;
  }
  if (raw.exa_api_key) {
    cfg.exa_api_key = String(raw.exa_api_key).trim() || null;
  }

  if (raw.providers && typeof raw.providers === 'object') {
    for (const [id, entry] of Object.entries(raw.providers)) {
      const canon = canonicalProviderName(id);
      if (!cfg.providers[canon] || !entry || typeof entry !== 'object') continue;
      const cleanKey = entry.api_key ? String(entry.api_key).trim() : '';
      const cleanModel = entry.model ? String(entry.model).trim() : '';
      const cleanUrl = entry.base_url ? String(entry.base_url).trim() : '';
      cfg.providers[canon].api_key = canon === 'ollama' ? null : cleanKey || null;
      if (cleanModel) cfg.providers[canon].model = cleanModel;
      if (cleanUrl) {
        cfg.providers[canon].base_url =
          canon === 'ollama' ? normalizeOllamaUrl(cleanUrl) : normalizeCustomBaseUrl(cleanUrl);
      }
    }
  }

  if (raw.custom_providers && typeof raw.custom_providers === 'object') {
    for (const [id, cp] of Object.entries(raw.custom_providers)) {
      const canon = canonicalProviderName(id);
      const baseUrl = normalizeCustomBaseUrl(cp?.base_url);
      if (!canon || !baseUrl) continue;
      cfg.custom_providers[canon] = {
        name: canon,
        base_url: baseUrl,
        api_key: cp?.api_key ? String(cp.api_key).trim() || null : null,
        model: cp?.model ? String(cp.model).trim() || 'default-model' : 'default-model',
      };
    }
  }

  if (Array.isArray(raw.recent_models)) {
    cfg.recent_models = raw.recent_models
      .filter((r) => r && r.provider_id && r.model_id)
      .map((r) => ({
        provider_id: canonicalProviderName(r.provider_id),
        model_id: String(r.model_id).trim(),
      }))
      .filter((r) => r.model_id && isRegisteredProvider(cfg, r.provider_id))
      .slice(0, 8);
  }
  if (raw.synced_models && typeof raw.synced_models === 'object') {
    const cleanSynced = {};
    for (const [pid, list] of Object.entries(raw.synced_models)) {
      const canon = canonicalProviderName(pid);
      if (!isRegisteredProvider(cfg, canon) || !Array.isArray(list)) continue;
      const merged = cleanSynced[canon] ? [...cleanSynced[canon]] : [];
      const seen = new Set(merged.map((m) => m.toLowerCase()));
      for (const item of list) {
        const clean = String(item || '').trim();
        if (!clean || seen.has(clean.toLowerCase())) continue;
        seen.add(clean.toLowerCase());
        merged.push(clean);
      }
      if (merged.length > 0) cleanSynced[canon] = merged;
    }
    cfg.synced_models = cleanSynced;
  }
  if (Array.isArray(raw.hidden_models)) {
    cfg.hidden_models = raw.hidden_models.filter((entry) => {
      const pid = getHiddenModelProviderId(entry);
      return !pid || isRegisteredProvider(cfg, pid);
    });
  }
  if (!isRegisteredProvider(cfg, cfg.default_provider)) {
    cfg.default_provider = pickFallbackProvider(cfg);
  }
  if (raw.language) {
    cfg.language = normalizeLanguageCode(raw.language);
  }
  if (typeof raw.auto_failover === 'boolean') {
    cfg.auto_failover = raw.auto_failover;
  }
  if (typeof raw.system_prompt === 'string') {
    cfg.system_prompt = raw.system_prompt.trim().slice(0, 8000);
  }
  if (raw.temperature !== null && raw.temperature !== undefined && raw.temperature !== '') {
    const t = Number(raw.temperature);
    if (Number.isFinite(t) && t >= 0 && t <= 2) {
      cfg.temperature = Math.round(t * 100) / 100;
    }
  }

  return cfg;
}

export function mergeSyncedModels(config, providerId, modelIds = []) {
  const canon = canonicalProviderName(providerId);
  if (!canon) return config;
  const existing = Array.isArray(config?.synced_models?.[canon]) ? config.synced_models[canon] : [];
  const merged = [];
  const seen = new Set();
  for (const rawId of [...existing, ...modelIds]) {
    const clean = String(rawId || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
  }
  return {
    ...config,
    synced_models: {
      ...(config?.synced_models || {}),
      [canon]: merged,
    },
  };
}

export function loadWebConfig(getLocalFn) {
  const v2 = getLocalFn(CONFIG_V2_KEY);
  if (v2) return normalizeWebConfig(v2);
  const legacy = getLocalFn(CONFIG_LEGACY_KEY);
  if (legacy) return normalizeWebConfig(legacy);
  return createEmptyWebConfig();
}

export function saveWebConfig(config, setLocalFn) {
  const normalized = normalizeWebConfig(config);
  setLocalFn(CONFIG_V2_KEY, normalized);
  return normalized;
}

export function recordRecentModel(config, providerId, modelId) {
  const canon = canonicalProviderName(providerId);
  const cleanModel = String(modelId || '').trim();
  if (!canon || !cleanModel) return config;

  const filtered = (config.recent_models || []).filter(
    (item) =>
      !(
        canonicalProviderName(item.provider_id) === canon &&
        item.model_id.toLowerCase() === cleanModel.toLowerCase()
      )
  );
  return {
    ...config,
    recent_models: [{ provider_id: canon, model_id: cleanModel }, ...filtered].slice(0, 8),
  };
}

export function resolveProviderEndpointUrl(providerId, config) {
  const canon = canonicalProviderName(providerId);
  if (!canon) return '';
  const custom = config?.custom_providers?.[canon];
  if (custom?.base_url) return normalizeCustomBaseUrl(custom.base_url);
  const entry = config?.providers?.[canon];
  if (entry?.base_url) {
    return canon === 'ollama' ? normalizeOllamaUrl(entry.base_url) : normalizeCustomBaseUrl(entry.base_url);
  }
  return BUILTIN_DEFAULTS[canon]?.base_url || '';
}

export function sortSessionsWithPins(sessions = []) {
  const list = Array.isArray(sessions) ? sessions : [];
  const pinned = [];
  const unpinned = [];
  for (const s of list) {
    if (s?.pinned) pinned.push(s);
    else unpinned.push(s);
  }
  return [...pinned, ...unpinned];
}

export function exportSessionsBackupJson(sessions = []) {
  return JSON.stringify(
    {
      format: 'lontar-sessions-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      sessions: Array.isArray(sessions) ? sessions : [],
    },
    null,
    2
  );
}

export function parseSessionsBackupJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || ''));
  } catch {
    throw new Error('Berkas cadangan sesi bukan JSON yang valid.');
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.sessions) ? parsed.sessions : null;
  if (!list) {
    throw new Error('Format cadangan sesi Lontar tidak dikenali.');
  }
  const cleaned = list
    .filter((s) => s && typeof s === 'object' && Array.isArray(s.messages))
    .map((s, idx) => ({
      id: String(s.id || `sess_imp_${Date.now().toString(36)}_${idx}`),
      name: String(s.name || 'Sesi Dipulihkan').slice(0, 120),
      provider: canonicalProviderName(s.provider) || 'groq',
      pinned: Boolean(s.pinned),
      createdAt: String(s.createdAt || new Date().toISOString()),
      messages: s.messages
        .filter((m) => m && typeof m === 'object' && typeof m.content === 'string')
        .map((m, mIdx) => ({
          ...m,
          id: String(m.id || `msg_imp_${idx}_${mIdx}`),
          role: m.role === 'assistant' ? 'assistant' : 'user',
        })),
    }));
  if (cleaned.length === 0) {
    throw new Error('Tidak ditemukan sesi yang valid di dalam berkas cadangan.');
  }
  return cleaned;
}

export function mergeRestoredSessions(existing = [], restored = []) {
  const byId = new Map();
  for (const s of Array.isArray(existing) ? existing : []) {
    if (s?.id) byId.set(s.id, s);
  }
  for (const s of Array.isArray(restored) ? restored : []) {
    if (!s?.id) continue;
    const prev = byId.get(s.id);
    if (!prev || (s.messages?.length || 0) >= (prev.messages?.length || 0)) {
      byId.set(s.id, s);
    }
  }
  return sortSessionsWithPins(Array.from(byId.values()));
}
