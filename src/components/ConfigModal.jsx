import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  BUILTIN_DEFAULTS,
  canonicalProviderName,
  mergeSyncedModels,
  normalizeCustomBaseUrl,
  normalizeOllamaUrl,
  normalizeWebConfig,
  removeCustomProvider,
} from '../core/storage';
import { checkBrowserCorsSupport, fetchProviderModels } from '../core/providers';
import { LANGUAGES, normalizeLanguageCode, tr } from '../core/i18n';
import {
  decryptBundle,
  encryptBundle,
  encryptCompactQrBundle,
  exportPayloadFromConfig,
  mergePayloadIntoConfig,
} from '../core/syncBundle';

const BUILTIN_OPTION_LABELS = {
  groq: 'Groq (Siap Browser)',
  gemini: 'Google Gemini (Siap Browser)',
  openrouter: 'OpenRouter (Siap Browser)',
  openai: 'OpenAI (Siap Browser)',
  anthropic: 'Anthropic Claude (Siap Browser)',
  sambanova: 'SambaNova (Siap Browser)',
  mistral: 'Mistral AI (Siap Browser)',
  github: 'GitHub Models',
  deepseek: 'DeepSeek (Diblokir CORS Browser / Tersimpan untuk CLI & Android)',
  ollama: 'Ollama Lokal (Khusus localhost / CLI)',
};

export default function ConfigModal({
  open,
  initialTab,
  initialImportText = '',
  config,
  onClose,
  onSaveConfig,
  onClearAllKeys,
  onExportSessionsBackup,
  onRestoreSessionsBackup,
  onClearSessionsOnly,
  onNotify,
}) {
  const [activeTab, setActiveTab] = useState(initialTab || 'sync');
  const [draft, setDraft] = useState(() => normalizeWebConfig(config));

  // Sync tab states
  const [exportPin, setExportPin] = useState('');
  const [exportOutput, setExportOutput] = useState('');
  const [exportQrDataUrl, setExportQrDataUrl] = useState('');
  const [exportQrError, setExportQrError] = useState('');
  const [importText, setImportText] = useState('');
  const [importPin, setImportPin] = useState('');
  const [replaceAll, setReplaceAll] = useState(false);
  const [confirmClearSessions, setConfirmClearSessions] = useState(false);

  // Custom provider creation fields
  const [customId, setCustomId] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customKey, setCustomKey] = useState('');

  // Live /models lookup state per providerId
  const [fetchingProvider, setFetchingProvider] = useState('');
  const [expandedProviders, setExpandedProviders] = useState({});

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab || 'sync');
      setDraft(normalizeWebConfig(config));
      if (initialImportText) {
        setImportText(initialImportText);
      }
    }
  }, [open, initialTab, initialImportText, config]);

  const lang = normalizeLanguageCode(draft.language);

  const tabs = [
    { id: 'sync', label: tr(lang, 'tabSync') },
    { id: 'providers', label: tr(lang, 'tabProviders') },
    { id: 'custom', label: tr(lang, 'tabCustom') },
    { id: 'prefs', label: tr(lang, 'tabPrefs') },
  ];

  const normalizedDraftForExport = () => {
    const next = normalizeWebConfig(draft);
    if (next.providers?.ollama?.base_url) {
      next.providers.ollama.base_url = normalizeOllamaUrl(next.providers.ollama.base_url);
    }
    return next;
  };

  const handleExport = async (downloadFile) => {
    try {
      const latestConfig = normalizedDraftForExport();
      const qrBundle = await encryptCompactQrBundle(latestConfig, exportPin, 'web');
      const fileBundle = downloadFile
        ? await encryptBundle(exportPayloadFromConfig(latestConfig, 'web'), exportPin)
        : qrBundle;
      setExportOutput(qrBundle);
      setExportQrError('');
      try {
        const qrUrl = await QRCode.toDataURL(qrBundle, {
          errorCorrectionLevel: 'L',
          margin: 2,
          width: 240,
          color: { dark: '#111215', light: '#FFFFFF' },
        });
        setExportQrDataUrl(qrUrl);
      } catch (qrErr) {
        setExportQrDataUrl('');
        setExportQrError(qrErr?.message || 'Paket terlalu besar untuk QR; gunakan berkas .lontar.');
      }

      if (downloadFile) {
        const blob = new Blob([fileBundle], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'lontar-keys.lontar';
        a.click();
        URL.revokeObjectURL(url);
        onNotify('Berkas lontar-keys.lontar diunduh dan QR Code siap dipindai.', 'success');
      } else {
        try {
          await navigator.clipboard.writeText(qrBundle);
        } catch {
          // Clipboard may be blocked on non-focused tabs; QR & textarea remain visible.
        }
        onNotify('QR Code & paket lontar1z. berhasil dibuat.', 'success');
      }
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleFileImportRead = async (file) => {
    if (!file) return;
    if (file.size > 1_048_576) {
      onNotify('Ukuran berkas melebihi batas 1 MB.', 'error');
      return;
    }
    try {
      const text = await file.text();
      setImportText(text.trim());
    } catch {
      onNotify('Gagal membaca berkas .lontar.', 'error');
    }
  };

  const handleImport = async () => {
    try {
      const payload = await decryptBundle(importText, importPin);
      const merged = mergePayloadIntoConfig(draft, payload, replaceAll);
      setDraft(merged);
      onSaveConfig(merged, false);
      onNotify(`Paket dari '${payload.source}' berhasil diimpor.`, 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleAddCustom = () => {
    const id = canonicalProviderName(customId);
    const model = customModel.trim() || 'default-model';
    const url = normalizeCustomBaseUrl(customUrl);
    const key = customKey.trim() || null;

    if (!id || !url) {
      onNotify('Isi ID Provider dan Base URL endpoint terlebih dahulu.', 'warning');
      return;
    }

    const updated = normalizeWebConfig({
      ...draft,
      default_provider: id,
      custom_providers: {
        ...(draft.custom_providers || {}),
        [id]: { name: id, base_url: url, api_key: key, model },
      },
    });
    setDraft(updated);
    onSaveConfig(updated, false);
    setCustomId('');
    setCustomModel('');
    setCustomUrl('');
    setCustomKey('');
    onNotify(`Endpoint kustom '${id}' disimpan.`, 'success');
  };

  const handleRemoveCustom = (name) => {
    const updated = removeCustomProvider(draft, name);
    setDraft(updated);
    onSaveConfig(updated, false);
    onNotify(`Endpoint kustom '${name}' dan daftar modelnya dihapus.`, 'success');
  };

  const handleFetchModels = async (providerId) => {
    setFetchingProvider(providerId);
    try {
      const latestDraft = normalizedDraftForExport();
      const { models } = await fetchProviderModels({
        providerId,
        config: latestDraft,
      });
      if (!models.length) {
        onNotify(`Endpoint /models '${providerId}' mengembalikan daftar kosong.`, 'warning');
        return;
      }
      const next = mergeSyncedModels(latestDraft, providerId, models);
      setDraft(next);
      onSaveConfig(next, false);
      onNotify(`Memuat ${models.length} model live dari ${providerId}.`, 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setFetchingProvider('');
    }
  };

  const updateProviderField = (id, field, value) => {
    setDraft((prev) => ({
      ...prev,
      providers: {
        ...prev.providers,
        [id]: {
          ...prev.providers[id],
          [field]: value,
        },
      },
    }));
  };

  const customKeys = Object.keys(draft.custom_providers || {});

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
        <div
          id="modal-config"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-config-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className="modal-content modal-content-config modal-enter-anim">
        <div className="modal-header">
          <h2 id="modal-config-title">Pengaturan API, Bahasa &amp; Sync Lontar</h2>
          <button
            type="button"
            id="btn-close-config"
            className="btn btn-ghost"
            aria-label="Tutup pengaturan"
            onClick={onClose}
          >
            Tutup
          </button>
        </div>

        <div className="modal-tabs" role="tablist" aria-label="Kategori pengaturan">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                className="modal-tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
              >
                {selected && (
                  <span className="modal-tab-bg" aria-hidden="true" />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="modal-body">
          {activeTab === 'sync' && (
            <section
              id="tab-pane-sync"
              className="tab-pane"
              style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer?.files?.[0];
                if (file) handleFileImportRead(file);
              }}
            >
              <div className="sync-card">
                <h3>Ekspor Paket &amp; QR Code ke CLI atau Android</h3>
                <p className="field-help">
                  Isi PIN lalu klik <strong>Buat QR &amp; Salin</strong> untuk menampilkan QR Code ringkas (<code>lontar1z.</code>) yang langsung bisa dipindai kamera Lontar Android, atau unduh sebagai berkas <code>.lontar</code>.
                </p>
                <div className="form-row">
                  <div className="form-group flex-1">
                    <label htmlFor="sync-export-pin">PIN Enkripsi (minimal 4 karakter)</label>
                    <input
                      type="password"
                      id="sync-export-pin"
                      className="form-control"
                      placeholder="Contoh: 2468"
                      autoComplete="off"
                      value={exportPin}
                      onChange={(e) => setExportPin(e.target.value)}
                    />
                  </div>
                  <div className="form-actions-inline">
                    <button
                      type="button"
                      id="btn-export-hash"
                      className="btn btn-primary"
                      onClick={() => handleExport(false)}
                    >
                      Buat QR &amp; Salin
                    </button>
                    <button
                      type="button"
                      id="btn-download-hash"
                      className="btn btn-outline"
                      onClick={() => handleExport(true)}
                    >
                      Unduh .lontar
                    </button>
                  </div>
                </div>
                {exportOutput && (
                  <div id="export-result-wrap" className="form-group">
                    {exportQrDataUrl ? (
                      <div className="sync-qr-box">
                        <img
                          src={exportQrDataUrl}
                          alt="QR Code paket lontar1z."
                          width="240"
                          height="240"
                          className="sync-qr-img"
                        />
                        <p className="field-help">
                          Pindai QR ini dari kamera Lontar Android (Pindai QR) lalu masukkan PIN yang sama.
                        </p>
                      </div>
                    ) : exportQrError ? (
                      <p className="field-help" style={{ color: 'var(--danger)' }}>
                        {exportQrError}
                      </p>
                    ) : null}
                    <label htmlFor="sync-export-output">String Paket Terenkripsi</label>
                    <textarea
                      id="sync-export-output"
                      className="form-control mono-sm"
                      rows={3}
                      readOnly
                      value={exportOutput}
                    />
                  </div>
                )}
              </div>

              <div className="sync-card">
                <h3>Impor dari CLI atau Perangkat Lain</h3>
                <p className="field-help">
                  Tempel teks awalan <code>lontar1.</code> atau unggah berkas{' '}
                  <code>.lontar</code> lalu masukkan PIN.
                </p>
                <div className="form-group">
                  <label htmlFor="sync-import-text">
                    Teks Paket <code>lontar1.</code>
                  </label>
                  <textarea
                    id="sync-import-text"
                    className="form-control mono-sm"
                    rows={3}
                    placeholder="lontar1...."
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                  />
                </div>
                <div className="form-row">
                  <div className="form-group flex-1">
                    <label htmlFor="sync-import-pin">PIN Dekripsi</label>
                    <input
                      type="password"
                      id="sync-import-pin"
                      className="form-control"
                      placeholder="PIN paket"
                      value={importPin}
                      onChange={(e) => setImportPin(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sync-import-file">
                      Atau pilih berkas <code>.lontar</code>
                    </label>
                    <input
                      type="file"
                      id="sync-import-file"
                      className="form-control"
                      accept=".lontar,.txt"
                      onChange={(e) => {
                        handleFileImportRead(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>
                <div className="form-actions-between">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      id="sync-import-replace"
                      checked={replaceAll}
                      onChange={(e) => setReplaceAll(e.target.checked)}
                    />
                    Timpa seluruh kunci lama di browser
                  </label>
                  <button
                    type="button"
                    id="btn-import-hash"
                    className="btn btn-primary"
                    onClick={handleImport}
                  >
                    Impor Paket
                  </button>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'providers' && (
            <section
              id="tab-pane-providers"
              className="tab-pane"
              style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
            >
              <div className="form-group">
                <label htmlFor="cfg-default-provider">Provider Utama</label>
                <select
                  id="cfg-default-provider"
                  className="form-control"
                  value={canonicalProviderName(draft.default_provider)}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      default_provider: canonicalProviderName(e.target.value),
                    }))
                  }
                >
                  {Object.keys(BUILTIN_DEFAULTS).map((id) => (
                    <option key={id} value={id}>
                      {BUILTIN_OPTION_LABELS[id] || id}
                    </option>
                  ))}
                  {customKeys.map((name) => (
                    <option key={name} value={name}>
                      {name} (Kustom)
                    </option>
                  ))}
                </select>
              </div>

              <div id="builtin-fields-container" className="provider-fields-list">
                {Object.values(BUILTIN_DEFAULTS).map((def) => {
                  const entry = draft.providers[def.id] || {};
                  const cors = checkBrowserCorsSupport(def.id, entry.base_url);
                  const canDiscover =
                    cors.supported && (def.id === 'ollama' || Boolean(entry.api_key));
                  const discovered = draft.synced_models?.[def.id] || [];

                  return (
                    <div key={def.id} className="provider-field-row">
                      <div className="provider-row-head">
                        <strong>{def.id}</strong>
                        <div className="form-actions-inline">
                          {canDiscover && (
                            <button
                              type="button"
                              className="btn btn-ghost"
                              disabled={fetchingProvider === def.id}
                              onClick={() => handleFetchModels(def.id)}
                            >
                              {fetchingProvider === def.id
                                ? tr(lang, 'fetchingModels')
                                : tr(lang, 'fetchModels')}
                            </button>
                          )}
                          <span className={`cors-tag ${cors.supported ? '' : 'blocked'}`}>
                            {cors.badge}
                          </span>
                        </div>
                      </div>

                      <div className="form-row">
                        <input
                          type="url"
                          className="form-control flex-1"
                          placeholder={def.base_url}
                          aria-label={`Base URL ${def.id}`}
                          value={entry.base_url || ''}
                          onChange={(e) => updateProviderField(def.id, 'base_url', e.target.value)}
                        />

                        {def.id !== 'ollama' && (
                          <input
                            type="password"
                            className="form-control flex-1"
                            placeholder={`API Key ${def.id}`}
                            aria-label={`API Key ${def.id}`}
                            value={entry.api_key || ''}
                            onChange={(e) => updateProviderField(def.id, 'api_key', e.target.value)}
                          />
                        )}

                        <input
                          type="text"
                          className="form-control flex-1"
                          placeholder={def.model}
                          aria-label={`Model default ${def.id}`}
                          value={entry.model ?? def.model}
                          onChange={(e) => updateProviderField(def.id, 'model', e.target.value)}
                        />
                      </div>

                      {fetchingProvider === def.id ? (
                        <div className="synced-model-chips" aria-hidden="true">
                          <span className="skeleton-bar" style={{ maxWidth: '130px' }} />
                          <span className="skeleton-bar" style={{ maxWidth: '170px' }} />
                          <span className="skeleton-bar" style={{ maxWidth: '110px' }} />
                        </div>
                      ) : discovered.length > 0 && (
                        <div className="synced-model-chips">
                          {(expandedProviders[def.id] ? discovered : discovered.slice(0, 12)).map((mid) => (
                            <button
                              key={mid}
                              type="button"
                              className={`model-chip-btn ${entry.model === mid ? 'selected' : ''}`}
                              onClick={() => {
                                updateProviderField(def.id, 'model', mid);
                                setDraft((prev) => ({ ...prev, default_provider: def.id }));
                              }}
                            >
                              {mid}
                            </button>
                          ))}
                          {discovered.length > 12 && (
                            <button
                              type="button"
                              className="model-chip-btn model-chip-more"
                              onClick={() =>
                                setExpandedProviders((prev) => ({
                                  ...prev,
                                  [def.id]: !prev[def.id],
                                }))
                              }
                            >
                              {expandedProviders[def.id]
                                ? tr(lang, 'collapseModels')
                                : tr(lang, 'showAllModels', { count: discovered.length - 12 })}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeTab === 'custom' && (
            <section
              id="tab-pane-custom"
              className="tab-pane"
              style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
            >
              <p className="field-help">
                Daftarkan endpoint OpenAI-compatible seperti Hugging Face Router (
                <code>https://router.huggingface.co/v1</code>) atau preset lain agar ikut
                tersinkron ke CLI dan Android.
              </p>

              <div className="form-row">
                <div className="form-group flex-1">
                  <label htmlFor="custom-id">ID Provider</label>
                  <input
                    type="text"
                    id="custom-id"
                    className="form-control"
                    placeholder="huggingface"
                    value={customId}
                    onChange={(e) => setCustomId(e.target.value)}
                  />
                </div>
                <div className="form-group flex-1">
                  <label htmlFor="custom-model">Model Default</label>
                  <input
                    type="text"
                    id="custom-model"
                    className="form-control"
                    placeholder="Qwen/Qwen3-4B"
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="custom-url">Base URL Endpoint API</label>
                <input
                  type="url"
                  id="custom-url"
                  className="form-control"
                  placeholder="https://router.huggingface.co/v1"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                />
              </div>

              <div className="form-row">
                <div className="form-group flex-1">
                  <label htmlFor="custom-key">API Key (opsional)</label>
                  <input
                    type="password"
                    id="custom-key"
                    className="form-control"
                    placeholder="hf_..."
                    value={customKey}
                    onChange={(e) => setCustomKey(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  id="btn-add-custom"
                  className="btn btn-primary"
                  onClick={handleAddCustom}
                >
                  Tambah Endpoint
                </button>
              </div>

              <div id="custom-providers-list" className="custom-list">
                {customKeys.length === 0 ? (
                  <p className="field-help">Belum ada endpoint kustom terdaftar.</p>
                ) : (
                  Object.values(draft.custom_providers).map((cp) => (
                    <div key={cp.name} className="custom-item">
                      <div className="custom-item-head">
                        <strong>
                          {cp.name} ({cp.model})
                        </strong>
                        <div className="form-actions-inline">
                          <button
                            type="button"
                            className="btn btn-ghost"
                            disabled={fetchingProvider === cp.name}
                            onClick={() => handleFetchModels(cp.name)}
                          >
                            {fetchingProvider === cp.name
                              ? tr(lang, 'fetchingModels')
                              : tr(lang, 'fetchModels')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => handleRemoveCustom(cp.name)}
                          >
                            {tr(lang, 'deleteConfirm')}
                          </button>
                        </div>
                      </div>
                      <code className="mono-sm">{cp.base_url}</code>
                      {(draft.synced_models?.[cp.name] || []).length > 0 && (
                        <div className="synced-model-chips">
                          {(expandedProviders[cp.name]
                            ? draft.synced_models[cp.name]
                            : draft.synced_models[cp.name].slice(0, 12)
                          ).map((mid) => (
                            <button
                              key={mid}
                              type="button"
                              className={`model-chip-btn ${cp.model === mid ? 'selected' : ''}`}
                              onClick={() => {
                                setDraft((prev) => ({
                                  ...prev,
                                  default_provider: cp.name,
                                  custom_providers: {
                                    ...prev.custom_providers,
                                    [cp.name]: { ...prev.custom_providers[cp.name], model: mid },
                                  },
                                }));
                              }}
                            >
                              {mid}
                            </button>
                          ))}
                          {draft.synced_models[cp.name].length > 12 && (
                            <button
                              type="button"
                              className="model-chip-btn model-chip-more"
                              onClick={() =>
                                setExpandedProviders((prev) => ({
                                  ...prev,
                                  [cp.name]: !prev[cp.name],
                                }))
                              }
                            >
                              {expandedProviders[cp.name]
                                ? tr(lang, 'collapseModels')
                                : tr(lang, 'showAllModels', {
                                    count: draft.synced_models[cp.name].length - 12,
                                  })}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {activeTab === 'prefs' && (
            <section
              id="tab-pane-prefs"
              className="tab-pane"
              style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <div className="sync-card">
                <h3>{tr(lang, 'langHeading')}</h3>
                <p className="field-help">{tr(lang, 'langHelp')}</p>
                <div className="lang-grid" role="radiogroup" aria-label={tr(lang, 'langHeading')}>
                  {LANGUAGES.map((entry) => {
                    const selected = lang === entry.code;
                    return (
                      <button
                        key={entry.code}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`lang-option-btn ${selected ? 'selected' : ''}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            language: entry.code,
                          }))
                        }
                      >
                        <span className="lang-option-native">{entry.nativeName}</span>
                        <span className="lang-option-meta">{entry.menuLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sync-card">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    id="pref-auto-failover"
                    checked={draft.auto_failover !== false}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        auto_failover: e.target.checked,
                      }))
                    }
                  />
                  {tr(lang, 'failoverToggle')}
                </label>
                <p className="field-help">{tr(lang, 'failoverHelp')}</p>
              </div>

              <div className="sync-card">
                <h3>{tr(lang, 'systemPromptHeading')}</h3>
                <div className="form-group">
                  <label htmlFor="pref-system-prompt">Instruksi Sistem Tambahan (opsional)</label>
                  <textarea
                    id="pref-system-prompt"
                    className="form-control"
                    rows={3}
                    placeholder={tr(lang, 'systemPromptPlaceholder')}
                    value={draft.system_prompt || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        system_prompt: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="form-group">
                  <div className="temp-slider-head">
                    <label htmlFor="pref-temperature">
                      {tr(lang, 'temperatureLabel')}:{' '}
                      <strong className="tabular">
                        {draft.temperature === null || draft.temperature === undefined
                          ? 'Default'
                          : Number(draft.temperature).toFixed(2)}
                      </strong>
                    </label>
                    {draft.temperature !== null && draft.temperature !== undefined && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setDraft((prev) => ({ ...prev, temperature: null }))}
                      >
                        Reset Default
                      </button>
                    )}
                  </div>
                  <input
                    id="pref-temperature"
                    type="range"
                    min="0"
                    max="2"
                    step="0.05"
                    value={draft.temperature ?? 0.7}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        temperature: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="sync-card">
                <h3>{tr(lang, 'backupHeading')}</h3>
                <p className="field-help">
                  Cadangkan atau pulihkan seluruh riwayat sesi obrolan dalam format JSON tanpa menyentuh API key Anda.
                </p>
                <div className="form-actions-inline" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    id="btn-backup-sessions"
                    className="btn btn-outline"
                    onClick={() => onExportSessionsBackup?.()}
                  >
                    {tr(lang, 'backupDownloadBtn')}
                  </button>
                  <label htmlFor="input-restore-sessions" className="btn btn-outline">
                    {tr(lang, 'backupRestoreBtn')}
                    <input
                      id="input-restore-sessions"
                      type="file"
                      accept=".json,application/json"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const text = await file.text();
                          onRestoreSessionsBackup?.(text);
                        } catch {
                          onNotify('Gagal membaca berkas cadangan JSON.', 'error');
                        }
                      }}
                    />
                  </label>
                  {!confirmClearSessions ? (
                    <button
                      type="button"
                      id="btn-clear-sessions-only"
                      className="btn btn-danger-outline"
                      onClick={() => setConfirmClearSessions(true)}
                    >
                      {tr(lang, 'clearSessionsOnlyBtn')}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          onClearSessionsOnly?.();
                          setConfirmClearSessions(false);
                        }}
                      >
                        Ya, Hapus Sesi Saja
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setConfirmClearSessions(false)}
                      >
                        Batal
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            id="btn-clear-keys"
            className="btn btn-danger-outline"
            onClick={() => {
              onClearAllKeys();
              setExportOutput('');
              setExportQrDataUrl('');
            }}
          >
            Hapus Semua Kunci Lokal
          </button>
          <button
            type="button"
            id="btn-save-config"
            className="btn btn-primary"
            onClick={() => {
              onSaveConfig(normalizedDraftForExport(), true);
              onNotify('Pengaturan browser disimpan.', 'success');
            }}
          >
            {tr(lang, 'closeSave')}
          </button>
        </div>
          </div>
        </div>
  );
}
