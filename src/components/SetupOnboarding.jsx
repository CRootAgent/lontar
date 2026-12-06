import { useRef, useState } from 'react';
import LontarLogo from './LontarLogo';
import { LANGUAGES, normalizeLanguageCode, tr } from '../core/i18n';
import { decryptBundle, mergePayloadIntoConfig } from '../core/syncBundle';

export default function SetupOnboarding({
  config,
  onSelectLanguage,
  onSaveImportedConfig,
  onOpenManualApiConfig,
  onSkipSetup,
  onNotify,
}) {
  const [bundleText, setBundleText] = useState('');
  const [pin, setPin] = useState('');
  const [replaceAll, setReplaceAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef(null);
  const lang = normalizeLanguageCode(config.language);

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

      <section className="setup-card" aria-labelledby="setup-heading">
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
          </div>
        </form>
      </section>
    </div>
  );
}
