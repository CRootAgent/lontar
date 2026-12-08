import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BUILTIN_DEFAULTS, canonicalProviderName } from '../core/storage';
import { checkBrowserCorsSupport } from '../core/providers';
import { LANGUAGES, normalizeLanguageCode, tr } from '../core/i18n';
import LontarLogo from './LontarLogo';

export default function SessionSidebar({
  config,
  activeModelId,
  activeEndpointUrl = '',
  sessionUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
  sessions,
  activeSessionId,
  busySessionId = '',
  defaultProvider,
  statusLabel,
  corsSupported,
  autoFailover,
  language = 'id',
  sidebarOpen,
  onSelectSession,
  onNewSession,
  onTogglePinSession,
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
  const [openMenuId, setOpenMenuId] = useState(null);
  const [menuOpenUp, setMenuOpenUp] = useState(false);
  const sessionListRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const lang = normalizeLanguageCode(language);

  useEffect(() => {
    if (!openMenuId) return undefined;
    const onPointerDown = (e) => {
      if (!e.target?.closest?.('.session-menu-wrap')) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  useEffect(() => {
    if (!sidebarOpen) setOpenMenuId(null);
  }, [sidebarOpen]);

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
  const hiddenSet = new Set(
    (config.hidden_models || [])
      .map((h) => {
        if (h && typeof h === 'object') {
          const pid = canonicalProviderName(h.provider_id || h.providerId);
          const mid = String(h.model_id || h.modelId || '').trim();
          return pid && mid ? `${pid}::${mid}`.toLowerCase() : mid.toLowerCase();
        }
        return String(h || '').trim().toLowerCase();
      })
      .filter(Boolean)
  );
  const isModelHidden = (provId, modelId) => {
    const canon = canonicalProviderName(provId);
    const key1 = `${canon}::${modelId}`.toLowerCase();
    const key2 = `${canon}:${modelId}`.toLowerCase();
    const key3 = String(modelId || '').toLowerCase();
    return hiddenSet.has(key1) || hiddenSet.has(key2) || hiddenSet.has(key3);
  };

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
        inert={!sidebarOpen ? '' : undefined}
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

        <div id="session-list" ref={sessionListRef} className="session-list">
          {filteredSessions.length === 0 ? (
            <p className="field-help" style={{ padding: '0.5rem' }}>
              {tr(lang, 'emptySessionSearch')}
            </p>
          ) : (
            filteredSessions.map((sess) => {
              const isActive = sess.id === activeSessionId;
              const isMenuOpen = openMenuId === sess.id;
              return (
                <div key={sess.id} className={`session-row ${isMenuOpen ? 'menu-open' : ''}`}>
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
                        className={`session-item ${isActive ? 'active' : ''} ${sess.pinned ? 'is-pinned' : ''}`}
                        onClick={() => onSelectSession(sess.id)}
                      >
                        <span className="session-item-title">
                          {busySessionId === sess.id && (
                            <span className="session-busy-dot" aria-label="Sedang merespons" />
                          )}
                          {sess.pinned && (
                            <span className="session-pin-tag" aria-label={tr(lang, 'pinnedBadge')}>
                              PIN
                            </span>
                          )}
                          {sess.name || 'Sesi'}
                        </span>
                        <span className="session-item-meta tabular">
                          {(sess.messages || []).length} ({sess.provider || defaultProvider})
                        </span>
                      </button>
                      <div className="session-menu-wrap">
                        <button
                          type="button"
                          className={`session-action-btn session-more-btn ${isMenuOpen ? 'open' : ''}`}
                          title={tr(lang, 'sessionActions')}
                          aria-label={`${tr(lang, 'sessionActions')} ${sess.name || 'sesi'}`}
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isMenuOpen) {
                              setOpenMenuId(null);
                              return;
                            }
                            const listEl = sessionListRef.current;
                            if (listEl) {
                              const listRect = listEl.getBoundingClientRect();
                              const btnRect = e.currentTarget.getBoundingClientRect();
                              const spaceBelow = listRect.bottom - btnRect.bottom;
                              const spaceAbove = btnRect.top - listRect.top;
                              setMenuOpenUp(spaceBelow < 148 && spaceAbove > 148);
                            } else {
                              setMenuOpenUp(false);
                            }
                            setOpenMenuId(sess.id);
                          }}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                            <circle cx="12" cy="5" r="1.75" />
                            <circle cx="12" cy="12" r="1.75" />
                            <circle cx="12" cy="19" r="1.75" />
                          </svg>
                        </button>

                        {isMenuOpen && (
                          <div
                            className={`session-menu-dropdown ${menuOpenUp ? 'menu-up' : ''}`}
                            role="menu"
                            aria-label={`${tr(lang, 'sessionActions')} ${sess.name || 'sesi'}`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              className={`session-menu-item ${sess.pinned ? 'is-pinned' : ''}`}
                              onClick={() => {
                                setOpenMenuId(null);
                                onTogglePinSession(sess.id);
                              }}
                            >
                              <svg viewBox="0 0 24 24" width="14" height="14" fill={sess.pinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M12 17v5" />
                                <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
                              </svg>
                              <span>{tr(lang, sess.pinned ? 'unpinSession' : 'pinSession')}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="session-menu-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                handleRenameClick(sess);
                              }}
                            >
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                              </svg>
                              <span>{tr(lang, 'renameSession')}</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="session-menu-item danger"
                              onClick={() => {
                                setOpenMenuId(null);
                                onDeleteSession(sess.id);
                              }}
                            >
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                <path d="M10 11v6" />
                                <path d="M14 11v6" />
                              </svg>
                              <span>{tr(lang, 'deleteSession')}</span>
                            </button>
                          </div>
                        )}
                      </div>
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

              {config.recent_models.filter((item) => !isModelHidden(item.provider_id, item.model_id)).length > 0 && (
                <optgroup label="Recent Models">
                  {config.recent_models
                    .filter((item) => !isModelHidden(item.provider_id, item.model_id))
                    .map((item) => (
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
                  if (isModelHidden(def.id, curModel) && `${def.id}::${curModel}` !== currentSelectValue) {
                    return null;
                  }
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

              {syncedEntries.some(([pid, models]) =>
                Array.isArray(models) && models.some((m) => !isModelHidden(pid, m))
              ) && (
                <optgroup label="Model Tersinkron (/models)">
                  {syncedEntries.flatMap(([pid, models]) => {
                    const canon = canonicalProviderName(pid);
                    return (Array.isArray(models) ? models : [])
                      .filter((m) => !isModelHidden(canon, m))
                      .map((m) => (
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
            className="sidebar-telemetry-pill tabular"
            title={activeEndpointUrl || 'Endpoint API'}
            onClick={() => onOpenConfig('providers')}
          >
            <span className="telemetry-line">
              {tr(lang, 'endpointLabel')}: {activeEndpointUrl || '-'}
            </span>
            <span className="telemetry-line">
              {tr(lang, 'tokenSessionTotal', {
                total: (sessionUsage?.totalTokens || 0).toLocaleString('id-ID'),
                prompt: (sessionUsage?.promptTokens || 0).toLocaleString('id-ID'),
                completion: (sessionUsage?.completionTokens || 0).toLocaleString('id-ID'),
              })}
            </span>
          </button>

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
