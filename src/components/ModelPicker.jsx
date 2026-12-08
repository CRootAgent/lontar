import { useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_DEFAULTS, canonicalProviderName, isRegisteredProvider } from '../core/storage';
import { checkBrowserCorsSupport } from '../core/providers';
import { tr } from '../core/i18n';

export default function ModelPicker({
  config,
  activeProvider,
  activeModelId,
  lang = 'id',
  onSelectProviderModel,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const wrapRef = useRef(null);
  const searchRef = useRef(null);

  const currentValue = `${activeProvider}::${activeModelId}`;

  const hiddenSet = useMemo(
    () =>
      new Set(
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
      ),
    [config.hidden_models]
  );

  const isHidden = (provId, modelId) => {
    const canon = canonicalProviderName(provId);
    const key1 = `${canon}::${modelId}`.toLowerCase();
    const key2 = `${canon}:${modelId}`.toLowerCase();
    const key3 = String(modelId || '').toLowerCase();
    return hiddenSet.has(key1) || hiddenSet.has(key2) || hiddenSet.has(key3);
  };

  const groupedOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (prov, model, badge = '') => {
      if (!q) return true;
      return (
        prov.toLowerCase().includes(q) ||
        model.toLowerCase().includes(q) ||
        badge.toLowerCase().includes(q)
      );
    };

    const groups = [];
    const seen = new Set();
    const pushItem = (bucket, item) => {
      const value = `${item.provider}::${item.model}`;
      if (seen.has(value) && bucket !== 'recent') return;
      if (bucket !== 'recent') seen.add(value);
      bucket.push({ ...item, value });
    };

    // 1. Recent Models (only registered providers, never deleted endpoints)
    const recentItems = [];
    for (const item of config.recent_models || []) {
      const prov = canonicalProviderName(item.provider_id);
      const model = String(item.model_id || '').trim();
      if (!prov || !model || !isRegisteredProvider(config, prov)) continue;
      if (isHidden(prov, model) && `${prov}::${model}` !== currentValue) continue;
      if (!matches(prov, model, 'recent')) continue;
      recentItems.push({
        provider: prov,
        model,
        badge: prov,
        status: 'Recent',
        value: `${prov}::${model}`,
      });
    }
    if (recentItems.length) {
      groups.push({ id: 'recent', label: 'Recent Models', items: recentItems });
    }

    // 2. Custom Endpoints
    const customItems = [];
    for (const cp of Object.values(config.custom_providers || {})) {
      const prov = canonicalProviderName(cp.name);
      const model = cp.model || 'default-model';
      if (!prov || (isHidden(prov, model) && `${prov}::${model}` !== currentValue)) continue;
      if (!matches(prov, model, 'kustom custom')) continue;
      pushItem(customItems, {
        provider: prov,
        model,
        badge: prov,
        status: 'Kustom',
      });
    }
    if (customItems.length) {
      groups.push({ id: 'custom', label: 'Endpoint Kustom', items: customItems });
    }

    // 3. Built-in Providers
    const builtinItems = [];
    for (const def of Object.values(BUILTIN_DEFAULTS)) {
      const curModel = config.providers?.[def.id]?.model || def.model;
      if (isHidden(def.id, curModel) && `${def.id}::${curModel}` !== currentValue) continue;
      const hasKey = Boolean(config.providers?.[def.id]?.api_key) || def.id === 'ollama';
      const cors = checkBrowserCorsSupport(def.id, config.providers?.[def.id]?.base_url);
      const status = !cors.supported ? cors.badge : hasKey ? 'Terhubung' : 'Belum diset';
      if (!matches(def.id, curModel, `${def.label} ${status}`)) continue;
      pushItem(builtinItems, {
        provider: def.id,
        model: curModel,
        badge: def.id,
        status,
        connected: hasKey && cors.supported,
      });
    }
    if (builtinItems.length) {
      groups.push({ id: 'builtin', label: 'Provider Bawaan', items: builtinItems });
    }

    // 4. Synced Models (/models) - strictly filtered to registered providers
    const syncedItems = [];
    for (const [pid, models] of Object.entries(config.synced_models || {})) {
      const canon = canonicalProviderName(pid);
      if (!isRegisteredProvider(config, canon) || !Array.isArray(models)) continue;
      for (const m of models) {
        const cleanModel = String(m || '').trim();
        if (!cleanModel) continue;
        if (isHidden(canon, cleanModel) && `${canon}::${cleanModel}` !== currentValue) continue;
        if (!matches(canon, cleanModel, 'synced')) continue;
        pushItem(syncedItems, {
          provider: canon,
          model: cleanModel,
          badge: canon,
          status: '/models',
        });
      }
    }
    if (syncedItems.length) {
      groups.push({ id: 'synced', label: 'Model Tersinkron (/models)', items: syncedItems });
    }

    return groups;
  }, [config, query, currentValue, hiddenSet]);

  const flatOptions = useMemo(
    () => groupedOptions.flatMap((g) => g.items),
    [groupedOptions]
  );

  useEffect(() => {
    setHighlightIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return undefined;
    const focusTimer = setTimeout(() => searchRef.current?.focus(), 20);
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectOption = (opt) => {
    if (!opt) return;
    onSelectProviderModel(opt.provider, opt.model);
    setOpen(false);
    setQuery('');
  };

  let runningIndex = -1;

  return (
    <div ref={wrapRef} className="model-picker">
      <button
        type="button"
        id="select-active-model"
        className={`model-picker-trigger ${open ? 'open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="model-picker-trigger-text">
          <span className="model-picker-trigger-prov">{activeProvider}</span>
          <span className="model-picker-trigger-model">{activeModelId}</span>
        </span>
        <svg
          className="model-picker-chevron"
          viewBox="0 0 24 24"
          width="15"
          height="15"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <div
          className="model-picker-popover"
          role="dialog"
          aria-label="Pilih Model dan Provider"
        >
          <div className="model-picker-search-wrap">
            <input
              ref={searchRef}
              type="search"
              className="form-control model-picker-search"
              placeholder={tr(lang, 'searchModelsPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHighlightIndex((idx) =>
                    flatOptions.length ? (idx + 1) % flatOptions.length : 0
                  );
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHighlightIndex((idx) =>
                    flatOptions.length ? (idx - 1 + flatOptions.length) % flatOptions.length : 0
                  );
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  selectOption(flatOptions[highlightIndex]);
                }
              }}
            />
          </div>

          <div className="model-picker-list" role="listbox" aria-label="Daftar model">
            {groupedOptions.length === 0 ? (
              <p className="model-picker-empty">{tr(lang, 'noMatchingModels')}</p>
            ) : (
              groupedOptions.map((group) => (
                <div key={group.id} className="model-picker-group">
                  <div className="model-picker-group-label">{group.label}</div>
                  {group.items.map((opt) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const isSelected = opt.value === currentValue;
                    const isHighlighted = idx === highlightIndex;
                    return (
                      <button
                        key={`${group.id}::${opt.value}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`model-picker-option ${isSelected ? 'selected' : ''} ${isHighlighted ? 'highlighted' : ''}`}
                        onMouseEnter={() => setHighlightIndex(idx)}
                        onClick={() => selectOption(opt)}
                      >
                        <span className="model-picker-opt-main">
                          <span className="model-picker-opt-model">{opt.model}</span>
                          <span className="model-picker-opt-prov">{opt.badge}</span>
                        </span>
                        <span className={`model-picker-opt-status ${opt.connected ? 'connected' : ''}`}>
                          {isSelected ? '✓' : opt.status}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
