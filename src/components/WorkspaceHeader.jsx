import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { normalizeLanguageCode, tr } from '../core/i18n';
import LontarLogo from './LontarLogo';

const MODES = [
  { id: 'build', label: 'Build' },
  { id: 'plan', label: 'Plan' },
  { id: 'study', label: 'Study' },
];

function getInitialWebTheme() {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme) {
    return document.documentElement.dataset.theme;
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)')?.matches) {
    return 'light';
  }
  return 'dark';
}

export default function WorkspaceHeader({
  config,
  sidebarOpen,
  isBusy,
  canCompact,
  onToggleSidebar,
  onSelectMode,
  onCompactSession,
  onOpenConfig,
}) {
  const prefersReducedMotion = useReducedMotion();
  const lang = normalizeLanguageCode(config.language);
  const [theme, setTheme] = useState(getInitialWebTheme);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('lontar_theme', next);
    } catch {
      // Ignore storage failures
    }
  };

  return (
    <header className="app-header">
      <div className="header-left">
        <button
          type="button"
          id="btn-toggle-sidebar"
          className="btn btn-icon"
          aria-expanded={sidebarOpen}
          aria-controls="sidebar-drawer"
          aria-label={sidebarOpen ? 'Tutup sidebar sesi' : 'Buka sidebar sesi'}
          title={sidebarOpen ? 'Tutup sidebar sesi' : 'Buka sidebar sesi'}
          onClick={onToggleSidebar}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="17" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>

        <a
          href="https://crootagent.github.io/"
          target="_blank"
          rel="noopener noreferrer"
          className="brand-row"
          aria-label="Lontar Landing Page"
        >
          <LontarLogo size={24} />
          <span className="app-name">Lontar Web</span>
        </a>
      </div>

      {/* Minimal Topbar Controls: Mode Build/Plan/Study + Ringkas */}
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
                      duration: prefersReducedMotion ? 0 : 0.34,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  />
                )}
                {m.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          id="btn-topbar-compact"
          className={`btn btn-outline mode-compact-btn ${canCompact ? '' : 'is-dimmed'}`}
          disabled={isBusy}
          title={canCompact ? 'Ringkas percakapan (/compact)' : 'Minimal 2 pesan percakapan untuk meringkas'}
          onClick={onCompactSession}
        >
          {tr(lang, 'compactBtn')}
        </button>
      </div>

      <div className="header-utility-icons">
        <button
          type="button"
          id="btn-theme-toggle"
          className="btn btn-icon"
          aria-label={theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang'}
          title={theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang'}
          onClick={toggleTheme}
        >
          {theme === 'light' ? (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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

        <button
          type="button"
          id="btn-toggle-config"
          className="btn btn-icon"
          aria-label={tr(lang, 'settings')}
          title={tr(lang, 'settings')}
          onClick={onOpenConfig}
        >
          <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
            <path d="M19.14,12.94c0.04,-0.3 0.06,-0.61 0.06,-0.94s-0.02,-0.64 -0.07,-0.94l2.03,-1.58c0.18,-0.14 0.23,-0.41 0.12,-0.61l-1.92,-3.32c-0.12,-0.22 -0.37,-0.29 -0.59,-0.22l-2.39,0.96c-0.5,-0.38 -1.03,-0.7 -1.62,-0.94L14.4,2.81c-0.04,-0.24 -0.24,-0.41 -0.48,-0.41h-3.84c-0.24,0 -0.43,0.17 -0.47,0.41L9.25,5.35c-0.59,0.24 -1.13,0.57 -1.62,0.94L5.24,5.33c-0.22,-0.08 -0.47,0 -0.59,0.22L2.74,8.87C2.62,9.08 2.66,9.34 2.86,9.48l2.03,1.58C4.84,11.36 4.8,11.69 4.8,12s0.02,0.64 0.07,0.94l-2.03,1.58c-0.18,0.14 -0.23,0.41 -0.12,0.61l1.92,3.32c0.12,0.22 0.37,0.29 0.59,0.22l2.39,-0.96c0.5,0.38 1.03,0.7 1.62,0.94l0.36,2.54c0.05,0.24 0.24,0.41 0.48,0.41h3.84c0.24,0 0.44,-0.17 0.47,-0.41l0.36,-2.54c0.59,-0.24 1.13,-0.56 1.62,-0.94l2.39,0.96c0.22,0.08 0.47,0 0.59,-0.22l1.92,-3.32c0.12,-0.22 0.07,-0.47 -0.12,-0.61L19.14,12.94zM12,15.6c-1.98,0 -3.6,-1.62 -3.6,-3.6s1.62,-3.6 3.6,-3.6s3.6,1.62 3.6,3.6S13.98,15.6 12,15.6z" />
          </svg>
        </button>
      </div>
    </header>
  );
}
