import { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import LontarLogo from './LontarLogo';
import { LANGUAGES, normalizeLanguageCode, tr } from '../core/i18n';
import { decryptBundle, mergePayloadIntoConfig } from '../core/syncBundle';

export default function SetupOnboarding({
  config,
  onSelectLanguage,
  onSaveImportedConfig,
  onOpenManualApiConfig,
  onOpenLegal,
  onSkipSetup,
  onNotify,
}) {
  const [bundleText, setBundleText] = useState('');
  const [pin, setPin] = useState('');
  const [replaceAll, setReplaceAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragBundleActive, setDragBundleActive] = useState(false);
  const [theme, setTheme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme
      : 'dark'
  );
  const fileInputRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const lang = normalizeLanguageCode(config.language);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('lontar_theme', next);
    } catch {
      // Ignore
    }
  };

  const handleLoadFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = (await file.text()).trim();
      if (!text) {
        onNotify('Berkas .lontar kosong.', 'warning');
        return;
      }
      setBundleText(text);
      onNotify('Berkas dimuat. Masukkan PIN dekripsi lalu aktifkan.', 'success');
    } catch {
      onNotify('Gagal membaca berkas .lontar.', 'error');
    }
  };

  const handleActivateImport = async (e) => {
    e.preventDefault();
    if (!bundleText.trim()) {
      onNotify('Tempel paket lontar1. atau pilih berkas .lontar terlebih dahulu.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const payload = await decryptBundle(bundleText.trim(), pin);
      const merged = mergePayloadIntoConfig(config, payload, replaceAll);
      onSaveImportedConfig(merged);
      onNotify('Paket kunci berhasil diaktifkan.', 'success');
    } catch (err) {
      onNotify(err?.message || 'Gagal mendekripsi paket lontar1.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="setup-screen">
      <div className="setup-topbar">
        <div className="brand-row">
          <LontarLogo size={26} />
          <span className="app-name">Lontar Web</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-icon"
            aria-label={theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang'}
            onClick={toggleTheme}
          >
            {theme === 'light' ? (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <line x1="12" y1="2" x2="12" y2="4" />
                <line x1="12" y1="20" x2="12" y2="22" />
                <line x1="4.93" y1="4.93" x2="6.34" y2="6.34" />
                <line x1="17.66" y1="17.66" x2="19.07" y2="19.07" />
                <line x1="2" y1="12" x2="4" y2="12" />
                <line x1="20" y1="12" x2="22" y2="12" />
                <line x1="6.34" y1="17.66" x2="4.93" y2="19.07" />
                <line x1="19.07" y1="4.93" x2="17.66" y2="6.34" />
              </svg>
            )}
          </button>

          <select
            id="setup-lang-select"
            className="lang-select"
            aria-label={tr(lang, 'langHeading')}
            value={lang}
            onChange={(e) => onSelectLanguage(e.target.value)}
          >
            {LANGUAGES.map((entry) => (
              <option key={entry.code} value={entry.code}>
                {entry.code.toUpperCase()} · {entry.nativeName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <motion.section
        className={`setup-card ${dragBundleActive ? 'drag-active' : ''}`}
        aria-labelledby="setup-heading"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 18, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragBundleActive) setDragBundleActive(true);
        }}
        onDragLeave={() => setDragBundleActive(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragBundleActive(false);
          const file = e.dataTransfer?.files?.[0];
          if (!file) return;
          try {
            const text = (await file.text()).trim();
            if (!text) {
              onNotify('Berkas .lontar kosong.', 'warning');
              return;
            }
            setBundleText(text);
            onNotify(`Berkas ${file.name} dimuat. Masukkan PIN dekripsi lalu aktifkan.`, 'success');
          } catch {
            onNotify('Gagal membaca berkas .lontar.', 'error');
          }
        }}
      >
        <div className="setup-hero">
          <LontarLogo size={46} />
          <h1 id="setup-heading">Siapkan Kredensial Lontar</h1>
          <p className="setup-desc">
            Impor paket <code>lontar1.</code> terenkripsi dari Lontar CLI/Desktop atau isi API key browser sebelum memulai obrolan.
          </p>
        </div>

        <form className="setup-form" onSubmit={handleActivateImport}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".lontar,.txt,text/plain"
            className="sr-only"
            onChange={handleLoadFile}
          />

          <div className="setup-file-row">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => fileInputRef.current?.click()}
            >
              Pilih Berkas .lontar
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={onOpenManualApiConfig}
            >
              {tr(lang, 'btnConfigApi')}
            </button>
          </div>

          <label htmlFor="setup-bundle-input" className="field-label">
            Tempel teks <code>lontar1.</code> (opsional jika sudah memuat berkas)
          </label>
          <textarea
            id="setup-bundle-input"
            className="form-control mono-sm"
            rows={3}
            placeholder="lontar1...."
            value={bundleText}
            onChange={(e) => setBundleText(e.target.value)}
          />

          <label htmlFor="setup-pin-input" className="field-label">
            PIN Dekripsi
          </label>
          <input
            id="setup-pin-input"
            type="password"
            className="form-control"
            placeholder="Minimal 4 karakter"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={replaceAll}
              onChange={(e) => setReplaceAll(e.target.checked)}
            />
            <span>Ganti semua kunci lokal browser yang tersimpan sebelumnya</span>
          </label>

          <div className="setup-actions">
            <button type="submit" className="btn btn-primary setup-cta" disabled={busy}>
              {busy ? 'Mendekripsi...' : 'Aktifkan & Buka Ruang Kerja'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onSkipSetup}
            >
              Masuk tanpa kunci dulu
            </button>
            {onOpenLegal && (
              <button
                type="button"
                className="btn btn-ghost setup-legal-link"
                onClick={() => onOpenLegal('privacy')}
              >
                {tr(lang, 'privacyTermsLink')}
              </button>
            )}
          </div>
        </form>
      </motion.section>
    </div>
  );
}
