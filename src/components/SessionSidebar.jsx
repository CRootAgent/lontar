import { useEffect, useMemo, useState } from 'react';
import { tr } from '../core/i18n';

export default function SessionSidebar({
  sessions,
  activeSessionId,
  defaultProvider,
  statusLabel,
  corsSupported,
  autoFailover,
  language = 'id',
  mobileOpen,
  isBusy,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onExportSession,
  onCompactSession,
  onOpenLegal,
  onCloseMobile,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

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

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const canCompact = (activeSession?.messages || []).filter((m) => !m.isError).length > 4;

  const handleRenameClick = (sess) => {
    const next = window.prompt(tr(language, 'renamePrompt'), sess.name || '');
    if (next && next.trim()) {
      onRenameSession(sess.id, next.trim());
    }
  };

  return (
    <>
      {mobileOpen && (
        <div
          id="sidebar-backdrop"
          className="drawer-backdrop"
          aria-hidden="true"
          onClick={onCloseMobile}
        />
      )}

      <aside
        id="sidebar-drawer"
        className={`sidebar ${mobileOpen ? 'open' : ''}`}
        aria-label={tr(language, 'sessions')}
      >
        <div className="sidebar-header">
          <span className="sidebar-title">{tr(language, 'sessions')}</span>
          <button
            type="button"
            id="btn-export-session"
            className="btn btn-ghost"
            onClick={onExportSession}
          >
            {tr(language, 'exportMd')}
          </button>
        </div>

        {sessions.length > 1 && (
          <div className="sidebar-search-wrap">
            <label htmlFor="session-search-input" className="sr-only">
              {tr(language, 'searchSessions')}
            </label>
            <input
              id="session-search-input"
              type="search"
              className="form-control session-search-input"
              placeholder={tr(language, 'searchSessions')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}

        <div id="session-list" className="session-list">
          {filteredSessions.length === 0 ? (
            <p className="field-help" style={{ padding: '0.5rem' }}>
              {tr(language, 'emptySessionSearch')}
            </p>
          ) : (
            filteredSessions.map((sess) => {
              const isActive = sess.id === activeSessionId;
              return (
                <div key={sess.id} className="session-row">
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
                    title={tr(language, 'deleteConfirm')}
                    aria-label={`${tr(language, 'deleteConfirm')} ${sess.name || 'sesi'}`}
                    onClick={() => onDeleteSession(sess.id)}
                  >
                    ×
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="sidebar-footer">
          {canCompact && (
            <button
              type="button"
              id="btn-compact-session"
              className="btn btn-outline btn-compact"
              disabled={isBusy}
              onClick={onCompactSession}
            >
              {tr(language, 'compactBtn')} (/compact)
            </button>
          )}
          <span
            id="cors-status-badge"
            className={`status-pill ${corsSupported ? '' : 'warning'}`}
          >
            {statusLabel}
          </span>
          <span className="field-help mono-sm">
            Failover: {autoFailover ? 'ON' : 'OFF'}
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
