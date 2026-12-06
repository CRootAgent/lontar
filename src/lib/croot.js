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

export function crootGetLocal(key) {
  if (storageModule && typeof storageModule.getLocal === 'function') {
    return storageModule.getLocal(key);
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function crootSetLocal(key, value) {
  if (storageModule && typeof storageModule.setLocal === 'function') {
    return storageModule.setLocal(key, value);
  }
  try {
    if (value === null || value === undefined) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(value));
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
