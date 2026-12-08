import {
  BUILTIN_DEFAULTS,
  canonicalProviderName,
  normalizeCustomBaseUrl,
  normalizeOllamaUrl,
  normalizeWebConfig,
} from './storage.js';

export const SYNC_PREFIX = 'lontar1';
export const SYNC_PREFIX_Z = 'lontar1z';
export const SYNC_PBKDF2_ITERATIONS = 210000;
export const MAX_BUNDLE_INPUT_BYTES = 1048576;
export const MIN_PIN_CHARS = 4;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const SYNC_AAD = textEncoder.encode('lontar-sync-v1');
const SYNC_AAD_Z = textEncoder.encode('lontar-sync-v1z');

async function transformBytes(bytes, StreamCtor, format, maxOutBytes = MAX_BUNDLE_INPUT_BYTES) {
  if (typeof StreamCtor !== 'function') {
    throw new Error('Kompresi deflate-raw tidak didukung oleh browser ini.');
  }
  const stream = new StreamCtor(format);
  const writer = stream.writable.getWriter();
  await writer.write(bytes);
  await writer.close();
  const reader = stream.readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxOutBytes) {
      throw new Error('Payload paket Lontar melebihi batas maksimum 1 MiB.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function deflateRaw(bytes) {
  return transformBytes(bytes, globalThis.CompressionStream, 'deflate-raw');
}

async function inflateRaw(bytes) {
  return transformBytes(bytes, globalThis.DecompressionStream, 'deflate-raw');
}

function toBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const clean = String(str || '').trim();
  if (!clean || !/^[A-Za-z0-9\-_]+$/.test(clean)) {
    throw new Error('Format Base64URL tidak valid.');
  }
  const padded = clean.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((clean.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export function validatePin(pin) {
  const s = String(pin || '');
  if ([...s].length < MIN_PIN_CHARS) {
    throw new Error(`PIN/passphrase minimal ${MIN_PIN_CHARS} karakter.`);
  }
  return s;
}

async function deriveAesGcmKey(pin, saltBytes, usages) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto tidak tersedia di lingkungan ini.');
  }
  const keyMaterial = await subtle.importKey(
    'raw',
    textEncoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: SYNC_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export function exportPayloadFromConfig(rawConfig, source = 'web') {
  const config = normalizeWebConfig(rawConfig);
  const defaultProv = canonicalProviderName(config.default_provider || 'groq');
  const providers = {};

  for (const [id, def] of Object.entries(BUILTIN_DEFAULTS)) {
    const entry = config.providers[id] || {};
    const key = entry.api_key ? String(entry.api_key).trim() || null : null;
    const rawUrl = entry.base_url ? String(entry.base_url).trim() : '';
    const normUrl = rawUrl
      ? id === 'ollama'
        ? normalizeOllamaUrl(rawUrl)
        : rawUrl
      : null;

    const configured =
      id === 'ollama'
        ? defaultProv === 'ollama' ||
          (normUrl && normUrl !== def.base_url) ||
          (entry.model && entry.model.trim() !== def.model)
        : Boolean(key || normUrl);

    providers[id] = configured
      ? {
          api_key: id === 'ollama' ? null : key,
          model: entry.model ? String(entry.model).trim() || null : null,
          base_url: normUrl,
        }
      : { api_key: null, model: null, base_url: null };
  }

  const customProviders = {};
  for (const [id, cp] of Object.entries(config.custom_providers || {})) {
    const canon = canonicalProviderName(id);
    const cleanUrl = normalizeCustomBaseUrl(cp.base_url);
    if (!canon || !cleanUrl) continue;
    customProviders[canon] = {
      name: canon,
      base_url: cleanUrl,
      api_key: cp.api_key ? String(cp.api_key).trim() || null : null,
      model: cp.model ? String(cp.model).trim() : 'default-model',
    };
  }

  return {
    v: 1,
    exported_at: new Date().toISOString(),
    source,
    default_provider: defaultProv,
    providers,
    custom_providers: customProviders,
    exa_api_key: config.exa_api_key || null,
    recent_models: config.recent_models || [],
    synced_models: config.synced_models || {},
    hidden_models: config.hidden_models || [],
  };
}

export async function encryptBundle(payloadObj, pin, explicitSalt = null, explicitIv = null) {
  const validPin = validatePin(pin);
  const rng = globalThis.crypto;
  const salt = explicitSalt || rng.getRandomValues(new Uint8Array(16));
  const iv = explicitIv || rng.getRandomValues(new Uint8Array(12));

  const key = await deriveAesGcmKey(validPin, salt, ['encrypt']);
  const plaintext = textEncoder.encode(JSON.stringify(payloadObj));
  const encryptedBuf = await rng.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: SYNC_AAD, tagLength: 128 },
    key,
    plaintext
  );
  const cipherBytes = new Uint8Array(encryptedBuf);
  return `${SYNC_PREFIX}.${toBase64Url(salt)}.${toBase64Url(iv)}.${toBase64Url(cipherBytes)}`;
}

export function exportCompactQrPayloadFromConfig(rawConfig, source = 'web') {
  const full = exportPayloadFromConfig(rawConfig, source);
  const compactProviders = {};
  for (const [id, entry] of Object.entries(full.providers || {})) {
    if (entry?.api_key || entry?.base_url) {
      const clean = {};
      if (entry.api_key) clean.api_key = entry.api_key;
      if (entry.model) clean.model = entry.model;
      if (entry.base_url) clean.base_url = entry.base_url;
      compactProviders[id] = clean;
    }
  }
  const out = {
    v: 1,
    source,
    default_provider: full.default_provider,
  };
  if (Object.keys(compactProviders).length > 0) out.providers = compactProviders;
  if (Object.keys(full.custom_providers || {}).length > 0) out.custom_providers = full.custom_providers;
  if (full.exa_api_key) out.exa_api_key = full.exa_api_key;
  return out;
}

export async function encryptCompactQrBundle(rawConfig, pin, source = 'web') {
  const validPin = validatePin(pin);
  const payloadObj = exportCompactQrPayloadFromConfig(rawConfig, source);
  const rng = globalThis.crypto;
  const salt = rng.getRandomValues(new Uint8Array(16));
  const iv = rng.getRandomValues(new Uint8Array(12));

  const key = await deriveAesGcmKey(validPin, salt, ['encrypt']);
  const compressed = await deflateRaw(textEncoder.encode(JSON.stringify(payloadObj)));
  const encryptedBuf = await rng.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: SYNC_AAD_Z, tagLength: 128 },
    key,
    compressed
  );
  const cipherBytes = new Uint8Array(encryptedBuf);
  return `${SYNC_PREFIX_Z}.${toBase64Url(salt)}.${toBase64Url(iv)}.${toBase64Url(cipherBytes)}`;
}

export async function decryptBundle(bundleString, pin) {
  const validPin = validatePin(pin);
  if (typeof bundleString !== 'string' || bundleString.length > MAX_BUNDLE_INPUT_BYTES) {
    throw new Error('Ukuran paket Lontar melebihi batas maksimum 1 MiB.');
  }

  const parts = bundleString.trim().split('.');
  if (parts.length !== 4 || (parts[0] !== SYNC_PREFIX && parts[0] !== SYNC_PREFIX_Z)) {
    throw new Error('PIN salah atau format paket Lontar tidak valid.');
  }
  const isCompressed = parts[0] === SYNC_PREFIX_Z;

  let salt;
  let iv;
  let cipherBytes;
  try {
    salt = fromBase64Url(parts[1]);
    iv = fromBase64Url(parts[2]);
    cipherBytes = fromBase64Url(parts[3]);
  } catch {
    throw new Error('PIN salah atau format paket Lontar tidak valid.');
  }

  if (salt.length !== 16 || iv.length !== 12 || cipherBytes.length < 16) {
    throw new Error('PIN salah atau format paket Lontar tidak valid.');
  }

  try {
    const key = await deriveAesGcmKey(validPin, salt, ['decrypt']);
    const decryptedBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: isCompressed ? SYNC_AAD_Z : SYNC_AAD, tagLength: 128 },
      key,
      cipherBytes
    );
    const plainBytes = isCompressed
      ? await inflateRaw(new Uint8Array(decryptedBuf))
      : new Uint8Array(decryptedBuf);
    const payload = JSON.parse(textDecoder.decode(plainBytes));
    if (!payload || payload.v !== 1) {
      throw new Error('Versi paket Lontar tidak didukung.');
    }
    return payload;
  } catch (err) {
    if (err?.message?.includes('Versi paket')) throw err;
    throw new Error('PIN salah atau format paket Lontar tidak valid.');
  }
}

export function mergePayloadIntoConfig(currentRawConfig, payload, replaceAll = false) {
  const target = replaceAll
    ? normalizeWebConfig(null)
    : normalizeWebConfig(currentRawConfig);

  if (payload?.providers && typeof payload.providers === 'object') {
    for (const [id, entry] of Object.entries(payload.providers)) {
      const canon = canonicalProviderName(id);
      if (!target.providers[canon] || !entry || typeof entry !== 'object') continue;
      if (entry.api_key && String(entry.api_key).trim() && canon !== 'ollama') {
        target.providers[canon].api_key = String(entry.api_key).trim();
      }
      if (entry.model && String(entry.model).trim()) {
        target.providers[canon].model = String(entry.model).trim();
      }
      if (entry.base_url && String(entry.base_url).trim()) {
        const cleanUrl = String(entry.base_url).trim();
        target.providers[canon].base_url =
          canon === 'ollama' ? normalizeOllamaUrl(cleanUrl) : cleanUrl;
      }
    }
  }

  if (payload?.custom_providers && typeof payload.custom_providers === 'object') {
    for (const [id, cp] of Object.entries(payload.custom_providers)) {
      const canon = canonicalProviderName(id);
      const baseUrl = normalizeCustomBaseUrl(cp?.base_url);
      if (!canon || !baseUrl) continue;
      target.custom_providers[canon] = {
        name: canon,
        base_url: baseUrl,
        api_key: cp?.api_key ? String(cp.api_key).trim() || null : null,
        model: cp?.model ? String(cp.model).trim() || 'default-model' : 'default-model',
      };
    }
  }

  if (payload?.exa_api_key && String(payload.exa_api_key).trim()) {
    target.exa_api_key = String(payload.exa_api_key).trim();
  }

  const combinedRecent = [
    ...(Array.isArray(payload?.recent_models) ? payload.recent_models : []),
    ...(target.recent_models || []),
  ];
  const dedupRecent = [];
  for (const item of combinedRecent) {
    if (!item?.provider_id || !item?.model_id) continue;
    const pid = canonicalProviderName(item.provider_id);
    const mid = String(item.model_id).trim();
    if (
      !dedupRecent.some(
        (x) => x.provider_id === pid && x.model_id.toLowerCase() === mid.toLowerCase()
      )
    ) {
      dedupRecent.push({ provider_id: pid, model_id: mid });
    }
  }
  target.recent_models = dedupRecent.slice(0, 8);

  if (payload?.synced_models && typeof payload.synced_models === 'object') {
    for (const [id, list] of Object.entries(payload.synced_models)) {
      if (!Array.isArray(list)) continue;
      const canon = canonicalProviderName(id);
      const prev = target.synced_models[canon] || [];
      target.synced_models[canon] = [...new Set([...prev, ...list])];
    }
  }

  if (Array.isArray(payload?.hidden_models)) {
    const mergedHidden = [...(target.hidden_models || [])];
    for (const h of payload.hidden_models) {
      if (!h?.provider_id || !h?.model_id) continue;
      const pid = canonicalProviderName(h.provider_id);
      const mid = String(h.model_id).trim();
      if (
        mid &&
        !mergedHidden.some(
          (x) => canonicalProviderName(x.provider_id) === pid && x.model_id.toLowerCase() === mid.toLowerCase()
        )
      ) {
        mergedHidden.push({ provider_id: pid, model_id: mid });
      }
    }
    target.hidden_models = mergedHidden;
  }

  const nextDefault = canonicalProviderName(payload?.default_provider || '');
  if (
    nextDefault &&
    (target.providers[nextDefault]?.api_key ||
      target.custom_providers[nextDefault] ||
      nextDefault === 'ollama' ||
      replaceAll)
  ) {
    target.default_provider = nextDefault;
  }

  return normalizeWebConfig(target);
}
