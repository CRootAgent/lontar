import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BUILTIN_DEFAULTS, canonicalProviderName } from '../core/storage';
import { checkBrowserCorsSupport } from '../core/providers';
import { LANGUAGES, normalizeLanguageCode, tr } from '../core/i18n';
import LontarLogo from './LontarLogo';

export default function SessionSidebar({
  config,
  activeModelId,
  sessions,
  activeSessionId,
  defaultProvider,
  statusLabel,
  corsSupported,
  autoFailover,
  language = 'id',
  sidebarOpen,
  onSelectSession,
  onNewSession,
  onRenameSession,
  onDeleteSession,
  onExportSession,
  onSelectProviderModel,
  onSelectLanguage,
  onOpenConfig,
  onOpenLegal,
  onCloseSidebar,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const prefersReducedMotion = useReducedMotion();
  const lang = normalizeLanguageCode(language);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const filteredSessions = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((sess) => {
      const nameMatch = String(sess.name || '').toLowerCase().includes(q);
      const msgMatch = (sess.messages || []).some((m) =>
        String(m.content || '').toLowerCase().includes(q)
      );
      return nameMatch || msgMatch;
    });
  }, [sessions, debouncedQuery]);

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

  const handleRenameClick = (sess) => {
    setEditingId(sess.id);
    setEditingTitle(sess.name || '');
  };

  const commitInlineRename = (id) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onRenameSession(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <>
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            id="sidebar-backdrop"
            className="drawer-backdrop mobile-backdrop-only"
            aria-hidden="true"
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            onClick={onCloseSidebar}
          />
        )}
      </AnimatePresence>

      <aside
        id="sidebar-drawer"
        className={`sidebar ${sidebarOpen ? 'open' : 'collapsed'}`}
        aria-label={tr(lang, 'sessions')}
        aria-hidden={!sidebarOpen}
      >
        <div className="sidebar-header">
          <span className="sidebar-brand">
            <LontarLogo size={18} />
            <span className="sidebar-title">{tr(lang, 'sessions')}</span>
          </span>
          <div className="sidebar-header-actions">
            <button
              type="button"
              id="btn-export-session"
              className="btn btn-ghost"
              onClick={onExportSession}
            >
              {tr(lang, 'exportMd')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              aria-label="Tutup sidebar"
              onClick={onCloseSidebar}
            >
              ×
            </button>
          </div>
        </div>

        <div className="sidebar-top-cta">
          <button
            type="button"
            id="btn-new-session"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={onNewSession}
          >
            {tr(lang, 'newSession')}
          </button>
        </div>

        {sessions.length > 1 && (
          <div className="sidebar-search-wrap">
            <label htmlFor="session-search-input" className="sr-only">
              {tr(lang, 'searchSessions')}
            </label>
            <input
              id="session-search-input"
              type="search"
              className="form-control session-search-input"
              placeholder={tr(lang, 'searchSessions')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}

        <div id="session-list" className="session-list">
          {filteredSessions.length === 0 ? (
            <p className="field-help" style={{ padding: '0.5rem' }}>
              {tr(lang, 'emptySessionSearch')}
            </p>
          ) : (
            filteredSessions.map((sess) => {
              const isActive = sess.id === activeSessionId;
              return (
                <div key={sess.id} className="session-row">
                  {editingId === sess.id ? (
                    <form
                      className="session-rename-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitInlineRename(sess.id);
                      }}
                    >
                      <input
                        type="text"
                        className="form-control session-rename-input"
                        value={editingTitle}
                        autoFocus
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                      />
                      <button
                        type="submit"
                        className="session-action-btn"
                        aria-label="Simpan nama sesi"
                        title="Simpan"
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        className="session-del-btn"
                        aria-label="Batal ubah nama"
                        title="Batal"
                        onClick={() => setEditingId(null)}
                      >
                        ×
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`session-item ${isActive ? 'active' : ''}`}
                        onClick={() => onSelectSession(sess.id)}
                      >
                        <span className="session-item-title">{sess.name || 'Sesi'}</span>
                        <span className="session-item-meta tabular">
                          {(sess.messages || []).length} ({sess.provider || defaultProvider})
                        </span>
                      </button>
                      <button
                        type="button"
                        className="session-action-btn"
                        title="Ubah nama sesi"
                        aria-label={`Ubah nama ${sess.name || 'sesi'}`}
                        onClick={() => handleRenameClick(sess)}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="session-del-btn"
                        title={tr(lang, 'deleteConfirm')}
                        aria-label={`${tr(lang, 'deleteConfirm')} ${sess.name || 'sesi'}`}
                        onClick={() => onDeleteSession(sess.id)}
                      >
                        ×
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-control-group">
            <label htmlFor="select-active-model" className="sidebar-control-label">
              Model &amp; Provider
            </label>
            <select
              id="select-active-model"
              className="form-control sidebar-select"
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
                  {config.recent_models.map((item) => (
                    <option
                      key={`recent::${item.provider_id}::${item.model_id}`}
                      value={`${item.provider_id}::${item.model_id}`}
                    >
                      {item.model_id} [{item.provider_id}]
                    </option>
                  ))}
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
          </div>

          <div className="sidebar-control-row">
            <select
              id="select-ui-language"
              className="form-control sidebar-lang-select"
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
              id="btn-sidebar-import"
              className="btn btn-outline sidebar-sync-btn"
              onClick={() => onOpenConfig('sync')}
            >
              Impor lontar1.
            </button>
          </div>

          <span
            id="cors-status-badge"
            className={`status-pill ${corsSupported ? '' : 'warning'}`}
          >
            {statusLabel} · Failover: {autoFailover ? 'ON' : 'OFF'}
          </span>

          <button
            type="button"
            id="btn-open-legal"
            className="btn btn-ghost sidebar-legal-btn"
            onClick={() => onOpenLegal('privacy')}
          >
            Privasi &amp; Hapus Data
          </button>
        </div>
      </aside>
    </>
  );
}
