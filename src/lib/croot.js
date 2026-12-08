// CrootJS Runtime Bridge (crootjs/lib@0.0.28 via CDN ES modules)
// Provides storage and toast helpers matching crootagent.github.io with safe local fallbacks.

const CROOT_BASE = 'https://cdn.jsdelivr.net/gh/crootjs/lib@0.0.28';

let storageModule = null;
let storagePromise = null;
let toastModule = null;
let toastPromise = null;

function warmCrootModules() {
  if (!storagePromise) {
    storagePromise = import(/* @vite-ignore */ `${CROOT_BASE}/storage.min.js`)
      .then((mod) => {
        storageModule = mod;
        return mod;
      })
      .catch(() => null);
  }
  if (!toastPromise) {
    toastPromise = import(/* @vite-ignore */ `${CROOT_BASE}/toast.min.js`)
      .then((mod) => {
        toastModule = mod;
        return mod;
      })
      .catch(() => null);
  }
}

warmCrootModules();

export function readCrootEnvelope(rawText) {
  if (!rawText) return null;
  try {
    const parsed = JSON.parse(rawText);
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Object.prototype.hasOwnProperty.call(parsed, 'value') &&
      Object.prototype.hasOwnProperty.call(parsed, 'expiresAt')
    ) {
      if (parsed.expiresAt !== null && Date.now() > Number(parsed.expiresAt)) {
        return { expired: true, value: null };
      }
      return { expired: false, value: parsed.value };
    }
    return { expired: false, value: parsed };
  } catch {
    return null;
  }
}

export function writeCrootEnvelope(value) {
  return JSON.stringify({ value, expiresAt: null });
}

export function crootGetLocal(key) {
  if (storageModule && typeof storageModule.getLocal === 'function') {
    const wrapped = storageModule.getLocal(key);
    if (wrapped !== null && wrapped !== undefined) {
      return wrapped;
    }
  }
  try {
    const raw = window.localStorage.getItem(key);
    const decoded = readCrootEnvelope(raw);
    if (!decoded) return null;
    if (decoded.expired) {
      window.localStorage.removeItem(key);
      return null;
    }
    return decoded.value;
  } catch {
    return null;
  }
}

export function crootSetLocal(key, value) {
  if (storageModule && typeof storageModule.setLocal === 'function') {
    if ((value === null || value === undefined) && typeof storageModule.deleteLocal === 'function') {
      return storageModule.deleteLocal(key);
    }
    return storageModule.setLocal(key, value);
  }
  try {
    if (value === null || value === undefined) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, writeCrootEnvelope(value));
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export async function crootToast(message, kind = 'success') {
  warmCrootModules();
  const mod = toastModule || (await toastPromise);
  if (mod) {
    if (kind === 'error' && typeof mod.toastError === 'function') {
      mod.toastError(message);
      return true;
    }
    if (kind === 'warning' && typeof mod.toastWarning === 'function') {
      mod.toastWarning(message);
      return true;
    }
    if (typeof mod.toastSuccess === 'function') {
      mod.toastSuccess(message);
      return true;
    }
  }
  return false;
}
