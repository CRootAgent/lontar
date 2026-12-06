import { motion, useReducedMotion } from 'motion/react';
import { BUILTIN_DEFAULTS, canonicalProviderName } from '../core/storage';
import { checkBrowserCorsSupport } from '../core/providers';
import { LANGUAGES, normalizeLanguageCode, tr } from '../core/i18n';

const MODES = [
  { id: 'build', label: 'Build' },
  { id: 'plan', label: 'Plan' },
  { id: 'study', label: 'Study' },
];

export default function WorkspaceHeader({
  config,
  activeModelId,
  mobileSidebarOpen,
  onToggleSidebar,
  onSelectMode,
  onSelectProviderModel,
  onSelectLanguage,
  onOpenConfig,
  onNewSession,
}) {
  const prefersReducedMotion = useReducedMotion();
  const lang = normalizeLanguageCode(config.language);
  const activeProv = canonicalProviderName(config.default_provider);
  const currentSelectValue = `${activeProv}::${activeModelId}`;

  const customList = Object.values(config.custom_providers || {});
  const syncedEntries = Object.entries(config.synced_models || {});

  const knownOptionValues = new Set([
    ...(config.recent_models || []).map((r) => `${r.provider_id}::${r.model_id}`),
    ...Object.values(BUILTIN_DEFAULTS).map(
      (def) => `${def.id}::${config.providers[def.id]?.model || def.model}`
    ),
    ...customList.map((cp) => `${cp.name}::${cp.model}`),
    ...syncedEntries.flatMap(([pid, models]) =>
      (Array.isArray(models) ? models : []).map((m) => `${canonicalProviderName(pid)}::${m}`)
    ),
  ]);

  return (
    <header className="app-header">
      <div className="header-left">
        <button
          type="button"
          id="btn-toggle-sidebar"
          className="btn btn-outline mobile-only"
          aria-expanded={mobileSidebarOpen}
          aria-controls="sidebar-drawer"
          onClick={onToggleSidebar}
        >
          {mobileSidebarOpen ? 'Tutup' : tr(lang, 'sessions')}
        </button>

        <a
          href="https://crootagent.github.io/"
          target="_blank"
          rel="noopener noreferrer"
          className="brand-row"
          aria-label="Lontar Landing Page"
        >
          <span className="brand-mark" aria-hidden="true">
            L&gt;
          </span>
          <span>
            <span className="app-name">Lontar Web</span>
            <span className="app-sub">{tr(lang, 'brandSub')}</span>
          </span>
        </a>
      </div>

      <div className="header-controls">
        <div className="mode-group" role="group" aria-label="Mode kerja Lontar">
          {MODES.map((m) => {
            const selected = (config.mode || 'build') === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className="mode-btn"
                aria-pressed={selected}
                onClick={() => onSelectMode(m.id)}
              >
                {selected && (
                  <motion.span
                    layoutId="web-mode-pill"
                    className="mode-pill-bg"
                    transition={{
                      duration: prefersReducedMotion ? 0 : 0.18,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  />
                )}
                {m.label}
              </button>
            );
          })}
        </div>

        <label htmlFor="select-active-model" className="sr-only">
          Pilih Model dan Provider Aktif
        </label>
        <select
          id="select-active-model"
          className="model-select"
          title="Pilih model aktif"
          value={currentSelectValue}
          onChange={(e) => {
            const [prov, ...rest] = e.target.value.split('::');
            onSelectProviderModel(prov, rest.join('::'));
          }}
        >
          {!knownOptionValues.has(currentSelectValue) && (
            <option value={currentSelectValue}>
              {activeProv}: {activeModelId}
            </option>
          )}

          {config.recent_models.length > 0 && (
            <optgroup label="Recent Models">
              {config.recent_models.map((item) => {
                const cors = checkBrowserCorsSupport(
                  item.provider_id,
                  config.custom_providers[item.provider_id]?.base_url ||
                    config.providers[item.provider_id]?.base_url
                );
                return (
                  <option
                    key={`recent::${item.provider_id}::${item.model_id}`}
                    value={`${item.provider_id}::${item.model_id}`}
                  >
                    {cors.supported
                      ? `${item.model_id} [${item.provider_id}]`
                      : `${item.model_id} [${item.provider_id} - ${cors.badge}]`}
                  </option>
                );
              })}
            </optgroup>
          )}

          <optgroup label="Provider Bawaan">
            {Object.values(BUILTIN_DEFAULTS).map((def) => {
              const curModel = config.providers[def.id]?.model || def.model;
              const hasKey = Boolean(config.providers[def.id]?.api_key);
              const cors = checkBrowserCorsSupport(def.id, config.providers[def.id]?.base_url);
              const statusTxt = !cors.supported
                ? cors.badge
                : hasKey
                  ? 'Terhubung'
                  : 'Belum diset';
              return (
                <option key={def.id} value={`${def.id}::${curModel}`}>
                  {def.id}: {curModel} ({statusTxt})
                </option>
              );
            })}
          </optgroup>

          {syncedEntries.some(([, models]) => Array.isArray(models) && models.length > 0) && (
            <optgroup label="Model Tersinkron (/models)">
              {syncedEntries.flatMap(([pid, models]) => {
                const canon = canonicalProviderName(pid);
                return (Array.isArray(models) ? models : []).map((m) => (
                  <option key={`sync::${canon}::${m}`} value={`${canon}::${m}`}>
                    {canon}: {m}
                  </option>
                ));
              })}
            </optgroup>
          )}

          {customList.length > 0 && (
            <optgroup label="Endpoint Kustom">
              {customList.map((cp) => (
                <option key={cp.name} value={`${cp.name}::${cp.model}`}>
                  {cp.name}: {cp.model}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        <label htmlFor="select-ui-language" className="sr-only">
          {tr(lang, 'langHeading')}
        </label>
        <select
          id="select-ui-language"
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

        <button
          type="button"
          id="btn-toggle-config"
          className="btn btn-outline"
          onClick={onOpenConfig}
        >
          {tr(lang, 'settings')}
        </button>

        <button type="button" id="btn-new-session" className="btn btn-primary" onClick={onNewSession}>
          {tr(lang, 'newSession')}
        </button>
      </div>
    </header>
  );
}
