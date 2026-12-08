import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import WorkspaceHeader from './components/WorkspaceHeader';
import SessionSidebar from './components/SessionSidebar';
import ChatStage from './components/ChatStage';
import SetupOnboarding from './components/SetupOnboarding';
import TokenConfirmDialog from './components/TokenConfirmDialog';

const ConfigModal = lazy(() => import('./components/ConfigModal'));
const LegalModal = lazy(() => import('./components/LegalModal'));
import { crootGetLocal, crootSetLocal, crootToast } from './lib/croot';
import {
  BUILTIN_DEFAULTS,
  CONFIG_LEGACY_KEY,
  CONFIG_V2_KEY,
  canonicalProviderName,
  createEmptyWebConfig,
  exportSessionsBackupJson,
  loadWebConfig,
  mergeRestoredSessions,
  normalizeWebConfig,
  parseSessionsBackupJson,
  recordRecentModel,
  resolveProviderEndpointUrl,
  saveWebConfig,
  sortSessionsWithPins,
} from './core/storage';
import {
  checkBrowserCorsSupport,
  compactSessionHistory,
  sendProviderChatWithFailover,
} from './core/providers';
import {
  computeAttachmentStats,
  processSelectedFile,
  shouldConfirmLargeAttachments,
} from './core/attachments';
import { getLanguageMeta, normalizeLanguageCode, tr } from './core/i18n';

const SESSIONS_KEY = 'lontar_sessions';
const ACTIVE_SESSION_KEY = 'lontar_active_session_id';
const DRAFTS_KEY = 'lontar_session_drafts';
const SETUP_DISMISSED_KEY = 'lontar_setup_dismissed';

function loadInitialSessions(defaultProvider) {
  const stored = crootGetLocal(SESSIONS_KEY);
  const validList =
    Array.isArray(stored) && stored.length > 0
      ? sortSessionsWithPins(stored.map((s) => ({ ...s, pinned: Boolean(s.pinned) })))
      : null;
  if (validList) {
    const savedActive = crootGetLocal(ACTIVE_SESSION_KEY);
    const activeId = validList.some((s) => s.id === savedActive) ? savedActive : validList[0].id;
    return { sessions: validList, activeId };
  }
  const initialId = `sess_${Date.now().toString(36)}`;
  return {
    sessions: [
      {
        id: initialId,
        name: 'Sesi Baru',
        provider: defaultProvider,
        pinned: false,
        createdAt: new Date().toISOString(),
        messages: [],
      },
    ],
    activeId: initialId,
  };
}

function applyProviderModelToConfig(baseConfig, prov, modelId) {
  const canon = canonicalProviderName(prov);
  const next = normalizeWebConfig({
    ...baseConfig,
    default_provider: canon,
    custom_providers: baseConfig.custom_providers[canon]
      ? {
          ...baseConfig.custom_providers,
          [canon]: { ...baseConfig.custom_providers[canon], model: modelId },
        }
      : baseConfig.custom_providers,
    providers: baseConfig.providers[canon]
      ? {
          ...baseConfig.providers,
          [canon]: { ...baseConfig.providers[canon], model: modelId },
        }
      : baseConfig.providers,
  });
  return recordRecentModel(next, canon, modelId);
}

const FILLER_PREFIXES = [
  'tolong ',
  'bantu aku ',
  'bantu saya ',
  'bantu ',
  'bisakah kamu ',
  'bisa ',
  'coba ',
  'jelaskan tentang ',
  'jelaskan ',
  'buatkan ',
  'buatin ',
  'please ',
  'can you ',
  'could you ',
  'help me ',
  'halo ',
  'hai ',
  'hey ',
];

function summarizeSessionTitle(rawPrompt) {
  let text = String(rawPrompt || '')
    .split('[Lampiran:')[0]
    .replace(/[`#*>\n\r]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return 'Sesi Baru';

  let changed = true;
  while (changed) {
    changed = false;
    const lower = text.toLowerCase();
    for (const prefix of FILLER_PREFIXES) {
      if (lower.startsWith(prefix) && text.length > prefix.length + 4) {
        text = text.slice(prefix.length).trimStart();
        changed = true;
        break;
      }
    }
  }

  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (text.length <= 36) return text;
  const clipped = text.slice(0, 36);
  const lastSpace = clipped.lastIndexOf(' ');
  const cut = lastSpace >= 16 ? clipped.slice(0, lastSpace) : clipped;
  return `${cut.replace(/[,.:;]+$/, '')}...`;
}

export default function App() {
  const [config, setConfig] = useState(() => loadWebConfig(crootGetLocal));
  const [sessionState, setSessionState] = useState(() =>
    loadInitialSessions(config.default_provider)
  );
  const [draftsBySession, setDraftsBySession] = useState(() => {
    const stored = crootGetLocal(DRAFTS_KEY);
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  });
  const [attachments, setAttachments] = useState([]);
  const [isBusy, setIsBusy] = useState(false);
  const [busySessionId, setBusySessionId] = useState('');
  const [streamingDraft, setStreamingDraft] = useState(null);
  const [busyStatus, setBusyStatus] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 820 : true
  );
  const [setupDismissed, setSetupDismissed] = useState(() => Boolean(crootGetLocal(SETUP_DISMISSED_KEY)));
  const [configModal, setConfigModal] = useState({ open: false, tab: 'sync', importText: '' });
  const [legalModal, setLegalModal] = useState({ open: false, tab: 'privacy' });
  const [tokenDialog, setTokenDialog] = useState({ message: '', onConfirm: null });
  const abortControllerRef = useRef(null);

  const lang = normalizeLanguageCode(config.language);

  // Sync HTML lang/dir attributes (supports RTL Arabic cleanly)
  useEffect(() => {
    const meta = getLanguageMeta(lang);
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir || 'ltr';
  }, [lang]);

  useEffect(() => {
    crootSetLocal(DRAFTS_KEY, draftsBySession);
  }, [draftsBySession]);

  // Live elapsed counter during generation
  useEffect(() => {
    if (!isBusy) {
      setElapsedSeconds(0);
      return undefined;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedSeconds((Date.now() - startedAt) / 1000);
    }, 200);
    return () => clearInterval(timer);
  }, [isBusy]);

  // Persist sessions cleanly
  useEffect(() => {
    crootSetLocal(SESSIONS_KEY, sessionState.sessions);
    crootSetLocal(ACTIVE_SESSION_KEY, sessionState.activeId);
  }, [sessionState]);

  // Abort active stream on unmount
  useEffect(() => () => abortControllerRef.current?.abort(), []);

  // Escape closes token dialog, stops active streaming, or closes mobile drawer
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (tokenDialog.message) {
        setTokenDialog({ message: '', onConfirm: null });
        return;
      }
      if (configModal.open || legalModal.open) {
        return;
      }
      if (isBusy) {
        abortControllerRef.current?.abort();
        return;
      }
      if (typeof window !== 'undefined' && window.innerWidth <= 820) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tokenDialog.message, configModal.open, legalModal.open, isBusy]);

  const activeSession =
    sessionState.sessions.find((s) => s.id === sessionState.activeId) || sessionState.sessions[0];
  const promptText = draftsBySession[activeSession?.id] || '';
  const setPromptText = useCallback(
    (nextVal) => {
      const sid = activeSession?.id;
      if (!sid) return;
      setDraftsBySession((prev) => {
        const value = typeof nextVal === 'function' ? nextVal(prev[sid] || '') : nextVal;
        if (!value) {
          if (!(sid in prev)) return prev;
          const copy = { ...prev };
          delete copy[sid];
          return copy;
        }
        return { ...prev, [sid]: value };
      });
    },
    [activeSession?.id]
  );

  const activeProvider = canonicalProviderName(config.default_provider);
  const activeModelId =
    config.custom_providers[activeProvider]?.model ||
    config.providers[activeProvider]?.model ||
    BUILTIN_DEFAULTS[activeProvider]?.model ||
    'default-model';

  const baseUrl =
    config.custom_providers[activeProvider]?.base_url ||
    config.providers[activeProvider]?.base_url;
  const activeEndpointUrl = resolveProviderEndpointUrl(activeProvider, config);
  const corsStatus = checkBrowserCorsSupport(activeProvider, baseUrl);
  const hasKey =
    Boolean(config.custom_providers[activeProvider]?.api_key) ||
    Boolean(config.providers[activeProvider]?.api_key) ||
    activeProvider === 'ollama';

  const statusBadgeText = `${activeProvider} (${
    hasKey ? corsStatus.badge : 'Kunci belum diset'
  })`;

  const sessionTokenTotals = (activeSession?.messages || []).reduce(
    (acc, m) => {
      if (m?.usage) {
        acc.promptTokens += Number(m.usage.promptTokens || 0);
        acc.completionTokens += Number(m.usage.completionTokens || 0);
        acc.totalTokens += Number(m.usage.totalTokens || 0);
      }
      return acc;
    },
    { promptTokens: 0, completionTokens: 0, totalTokens: 0 }
  );

  const persistWebConfig = useCallback((nextCfg) => {
    const clean = normalizeWebConfig(nextCfg);
    setConfig(clean);
    saveWebConfig(clean, crootSetLocal);
    return clean;
  }, []);

  const handleSelectMode = (mode) => {
    persistWebConfig({ ...config, mode });
  };

  const handleSelectLanguage = (nextLang) => {
    persistWebConfig({ ...config, language: normalizeLanguageCode(nextLang) });
  };

  const handleSelectProviderModel = (prov, modelId) => {
    persistWebConfig(applyProviderModelToConfig(config, prov, modelId));
  };

  const handleNewSession = () => {
    const id = `sess_${Date.now().toString(36)}`;
    setSessionState((prev) => ({
      activeId: id,
      sessions: sortSessionsWithPins([
        {
          id,
          name: `Sesi ${prev.sessions.length + 1}`,
          provider: activeProvider,
          pinned: false,
          createdAt: new Date().toISOString(),
          messages: [],
        },
        ...prev.sessions,
      ]),
    }));
    crootToast('Sesi baru dibuat.', 'success');
  };

  const handleTogglePinSession = (id) => {
    let nextPinned = false;
    setSessionState((prev) => {
      const toggled = prev.sessions.map((s) => {
        if (s.id !== id) return s;
        nextPinned = !s.pinned;
        return { ...s, pinned: nextPinned };
      });
      return { ...prev, sessions: sortSessionsWithPins(toggled) };
    });
    crootToast(nextPinned ? 'Sesi dipin ke atas.' : 'Pin sesi dilepas.', 'success');
  };

  const handleRenameSession = (id, newName) => {
    setSessionState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === id ? { ...s, name: newName } : s)),
    }));
  };

  const handleDeleteSession = (id) => {
    setSessionState((prev) => {
      if (prev.sessions.length <= 1) {
        return {
          ...prev,
          sessions: prev.sessions.map((s) => (s.id === id ? { ...s, messages: [] } : s)),
        };
      }
      const remaining = prev.sessions.filter((s) => s.id !== id);
      const nextActive = prev.activeId === id ? remaining[0].id : prev.activeId;
      return { activeId: nextActive, sessions: remaining };
    });
  };

  const handleExportSessionMd = () => {
    if (!activeSession) return;
    let md = `# Lontar Web Session: ${activeSession.name}\n\n`;
    md += `- Provider: ${activeSession.provider}\n- Tanggal: ${activeSession.createdAt}\n\n---\n\n`;
    (activeSession.messages || []).forEach((m) => {
      const who = m.role === 'user' ? tr(lang, 'you') : `Lontar (${m.model || ''})`;
      md += `### ${who}\n\n${m.content}\n\n`;
    });

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lontar-${activeSession.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
    crootToast('Sesi berhasil diekspor ke Markdown.', 'success');
  };

  const handleCompactSession = async () => {
    if (isBusy || !activeSession) return;
    const targetId = activeSession.id;
    const compactableCount = (activeSession.messages || []).filter(
      (m) => m && !m.isError && !m.isUiNotice && (m.role === 'user' || m.role === 'assistant')
    ).length;
    if (compactableCount < 2) {
      crootToast('Minimal 2 pesan percakapan untuk diringkas.', 'warning');
      return;
    }

    setIsBusy(true);
    setBusySessionId(targetId);
    setBusyStatus('Meringkas riwayat percakapan...');
    setStreamingDraft(null);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const { messages: compacted, usedAi, compactedCount, providerId: usedProv, model: usedModel, failedOverFrom } =
        await compactSessionHistory({
          providerId: activeProvider,
          model: activeModelId,
          config,
          messages: activeSession.messages || [],
          language: lang,
          signal: controller.signal,
        });
      if (compactedCount > 0) {
        if (failedOverFrom && usedProv && usedModel) {
          persistWebConfig(applyProviderModelToConfig(config, usedProv, usedModel));
        }
        setSessionState((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === targetId
              ? { ...s, provider: usedProv || s.provider, messages: compacted }
              : s
          ),
        }));
        crootToast(
          `${compactedCount} pesan diringkas (${usedAi ? 'AI' : 'lokal'}).`,
          'success'
        );
      } else {
        crootToast('Minimal 2 pesan percakapan untuk diringkas.', 'warning');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        crootToast(err.message, 'error');
      }
    } finally {
      abortControllerRef.current = null;
      setIsBusy(false);
      setBusySessionId('');
      setBusyStatus('');
    }
  };

  const handleExportSessionsBackup = () => {
    const json = exportSessionsBackupJson(sessionState.sessions);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lontar-sessions-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    crootToast(`Cadangan ${sessionState.sessions.length} sesi diunduh.`, 'success');
  };

  const handleRestoreSessionsBackup = (rawText) => {
    try {
      const parsed = parseSessionsBackupJson(rawText);
      setSessionState((prev) => {
        const merged = mergeRestoredSessions(prev.sessions, parsed);
        return {
          activeId: merged.some((s) => s.id === prev.activeId) ? prev.activeId : merged[0].id,
          sessions: merged,
        };
      });
      crootToast(`${parsed.length} sesi berhasil dipulihkan dari JSON.`, 'success');
    } catch (err) {
      crootToast(err.message, 'error');
    }
  };

  const handleClearSessionsOnly = () => {
    const freshId = `sess_${Date.now().toString(36)}`;
    const freshSessions = [
      {
        id: freshId,
        name: 'Sesi Baru',
        provider: activeProvider,
        pinned: false,
        createdAt: new Date().toISOString(),
        messages: [],
      },
    ];
    setSessionState({ activeId: freshId, sessions: freshSessions });
    setDraftsBySession({});
    crootSetLocal(DRAFTS_KEY, null);
    crootToast('Semua riwayat sesi dibersihkan. API key tetap aman tersimpan.', 'success');
  };

  const handleWipeAllBrowserData = () => {
    const empty = createEmptyWebConfig();
    empty.language = lang;
    setConfig(empty);
    crootSetLocal(CONFIG_V2_KEY, null);
    crootSetLocal(CONFIG_LEGACY_KEY, null);
    crootSetLocal(DRAFTS_KEY, null);
    crootSetLocal(SETUP_DISMISSED_KEY, null);
    setDraftsBySession({});
    setSetupDismissed(false);
    const freshId = `sess_${Date.now().toString(36)}`;
    const freshSessions = [
      {
        id: freshId,
        name: 'Sesi Baru',
        provider: empty.default_provider,
        createdAt: new Date().toISOString(),
        messages: [],
      },
    ];
    setSessionState({ activeId: freshId, sessions: freshSessions });
    crootSetLocal(SESSIONS_KEY, null);
    crootSetLocal(ACTIVE_SESSION_KEY, null);
    crootToast('Seluruh kunci & riwayat sesi browser telah dihapus.', 'success');
  };

  const handleAttachFiles = async (files) => {
    const parsedItems = [];
    for (const f of files) {
      try {
        const parsed = await processSelectedFile(f);
        parsedItems.push(parsed);
      } catch (err) {
        crootToast(err.message, 'error');
      }
    }
    if (parsedItems.length > 0) {
      setAttachments((prev) => [...prev, ...parsedItems]);
    }
  };

  const handleDropLontarFile = async (file) => {
    if (!file) return;
    try {
      const text = (await file.text()).trim();
      if (!text) {
        crootToast('Berkas .lontar kosong.', 'warning');
        return;
      }
      setConfigModal({ open: true, tab: 'sync', importText: text });
      crootToast(`Berkas ${file.name} dimuat ke panel Sinkronisasi.`, 'success');
    } catch {
      crootToast('Gagal membaca berkas .lontar.', 'error');
    }
  };

  const handleDeleteMessage = (msgId) => {
    if (isBusy || !activeSession) return;
    const targetId = activeSession.id;
    setSessionState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === targetId
          ? { ...s, messages: (s.messages || []).filter((m) => m.id !== msgId) }
          : s
      ),
    }));
  };

  const handleEditMessage = (msgId) => {
    if (isBusy || !activeSession) return;
    const list = activeSession.messages || [];
    const idx = list.findIndex((m) => m.id === msgId);
    if (idx < 0) return;
    const cleanText = String(list[idx].content || '').split('\n\n[Lampiran:')[0].trim();
    const targetId = activeSession.id;
    setSessionState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === targetId ? { ...s, messages: (s.messages || []).slice(0, idx) } : s
      ),
    }));
    setPromptText(cleanText);
  };

  const handleRegenerateMessage = (msgId) => {
    if (isBusy || !activeSession) return;
    const list = activeSession.messages || [];
    const idx = list.findIndex((m) => m.id === msgId);
    if (idx < 0) return;
    let userIdx = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (list[i]?.role === 'user') {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) {
      crootToast('Tidak ditemukan pesan pengguna untuk diulang.', 'warning');
      return;
    }
    const cleanPrompt = String(list[userIdx].content || '').split('\n\n[Lampiran:')[0].trim();
    const historyBeforeUser = list.slice(0, userIdx);
    dispatchPrompt(cleanPrompt || 'Lanjutkan.', [], historyBeforeUser);
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
  };

  const dispatchPrompt = async (finalPrompt, snapshotAttachments, overrideBaseMessages = null) => {
    const targetSessionId = activeSession.id;
    const startedAtMs = Date.now();
    const attachmentNote =
      snapshotAttachments.length > 0
        ? `\n\n[Lampiran: ${snapshotAttachments.map((a) => a.name).join(', ')}]`
        : '';

    const userMsg = {
      id: `msg_u_${Date.now().toString(36)}`,
      role: 'user',
      content: `${finalPrompt}${attachmentNote}`,
      timestamp: new Date().toISOString(),
    };

    const baseMessages = Array.isArray(overrideBaseMessages)
      ? overrideBaseMessages
      : activeSession.messages || [];
    const existingMessages = [...baseMessages, userMsg];

    setSessionState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => {
        if (s.id !== targetSessionId) return s;
        return {
          ...s,
          name:
            (s.name === 'Sesi Baru' || /^Sesi \d+$/.test(s.name)) && baseMessages.length === 0
              ? summarizeSessionTitle(finalPrompt)
              : s.name,
          provider: activeProvider,
          messages: existingMessages,
        };
      }),
    }));

    const nextCfg = recordRecentModel(config, activeProvider, activeModelId);
    persistWebConfig(nextCfg);
    setPromptText('');
    setAttachments([]);
    setIsBusy(true);
    setBusySessionId(targetSessionId);
    setBusyStatus(tr(lang, 'connecting', { provider: activeProvider, model: activeModelId }));
    setStreamingDraft({ content: '', thinking: '', providerId: activeProvider, model: activeModelId });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let lastStreamSnap = { content: '', thinking: '', providerId: activeProvider, model: activeModelId };

    try {
      const result = await sendProviderChatWithFailover({
        providerId: activeProvider,
        model: activeModelId,
        config: nextCfg,
        messages: existingMessages,
        attachments: snapshotAttachments,
        mode: nextCfg.mode || 'build',
        language: lang,
        allowFailover: nextCfg.auto_failover !== false,
        signal: controller.signal,
        onStatus: (info) => {
          const msg =
            info.phase === 'failover'
              ? `Failover: ${info.fromProviderId} -> ${info.providerId} (${info.model})...`
              : tr(lang, 'connecting', { provider: info.providerId, model: info.model });
          setBusyStatus(msg);
          lastStreamSnap = {
            ...lastStreamSnap,
            providerId: info.providerId,
            model: info.model,
            content: '',
            thinking: '',
          };
          setStreamingDraft({ ...lastStreamSnap });
        },
        onDelta: ({ text, thinking }) => {
          lastStreamSnap = {
            ...lastStreamSnap,
            content: text,
            thinking,
          };
          setStreamingDraft({ ...lastStreamSnap });
        },
      });

      const okMsg = {
        id: `msg_a_${Date.now().toString(36)}`,
        role: 'assistant',
        content: result.content,
        thinking: result.thinking || '',
        model: `${result.model} / ${result.providerId}`,
        failedOverFrom: result.failedOverFrom,
        usage: result.usage || null,
        durationMs: Math.max(0, Date.now() - startedAtMs),
        timestamp: new Date().toISOString(),
      };
      if (result.failedOverFrom && result.providerId && result.model) {
        persistWebConfig(applyProviderModelToConfig(nextCfg, result.providerId, result.model));
        crootToast(
          `Failover aktif: model dialihkan ke ${result.model} (${result.providerId}).`,
          'info'
        );
      }
      setSessionState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                provider: result.providerId || s.provider,
                messages: [...s.messages, okMsg],
              }
            : s
        ),
      }));
    } catch (err) {
      if (err?.name === 'AbortError') {
        const partial = lastStreamSnap.content.trim();
        const noticeMsg = {
          id: `msg_abort_${Date.now().toString(36)}`,
          role: 'assistant',
          isError: !partial,
          content: partial || tr(lang, 'abortedMsg'),
          thinking: lastStreamSnap.thinking || '',
          model: `${lastStreamSnap.model} / ${lastStreamSnap.providerId} (stopped)`,
          timestamp: new Date().toISOString(),
        };
        setSessionState((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === targetSessionId ? { ...s, messages: [...s.messages, noticeMsg] } : s
          ),
        }));
        crootToast(tr(lang, 'abortedMsg'), 'warning');
      } else {
        crootToast(err.message, 'error');
        const errMsg = {
          id: `msg_err_${Date.now().toString(36)}`,
          role: 'assistant',
          isError: true,
          content: `Galat: ${err.message}`,
          model: `${activeProvider} / error`,
          timestamp: new Date().toISOString(),
        };
        setSessionState((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === targetSessionId ? { ...s, messages: [...s.messages, errMsg] } : s
          ),
        }));
      }
    } finally {
      abortControllerRef.current = null;
      setIsBusy(false);
      setBusySessionId('');
      setStreamingDraft(null);
      setBusyStatus('');
    }
  };

  const handleSubmitPrompt = () => {
    if (isBusy) return;
    const trimmed = promptText.trim();
    if (!trimmed && attachments.length === 0) return;

    if (trimmed === '/compact' && attachments.length === 0) {
      setPromptText('');
      handleCompactSession();
      return;
    }

    const finalPrompt = trimmed || 'Analisis seluruh berkas lampiran ini.';
    const snapshot = [...attachments];

    if (shouldConfirmLargeAttachments(snapshot, finalPrompt)) {
      const stats = computeAttachmentStats(snapshot, finalPrompt);
      setTokenDialog({
        message: `Lampiran Anda berjumlah ${stats.chars.toLocaleString('id-ID')} karakter (perkiraan ~${stats.estimatedTokens.toLocaleString('id-ID')} token). Pengiriman konteks besar dapat menghabiskan kuota API dengan cepat. Lanjutkan mengirim?`,
        onConfirm: () => {
          setTokenDialog({ message: '', onConfirm: null });
          dispatchPrompt(finalPrompt, snapshot);
        },
      });
      return;
    }

    dispatchPrompt(finalPrompt, snapshot);
  };

  const hasAnyConfiguredKey =
    Object.values(config.providers || {}).some((p) => Boolean(p?.api_key)) ||
    Object.keys(config.custom_providers || {}).length > 0 ||
    canonicalProviderName(config.default_provider) === 'ollama';
  const showFirstRunSetup = !hasAnyConfiguredKey && !setupDismissed;
  const isActiveSessionBusy = isBusy && busySessionId === activeSession?.id;
  const canCompactActive =
    (activeSession?.messages || []).filter((m) => !m.isError && !m.isUiNotice).length >= 2;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        {showFirstRunSetup ? (
          <motion.div
            key="setup-stage"
            className="stage-shell"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          >
            <SetupOnboarding
              config={config}
              onSelectLanguage={handleSelectLanguage}
              onSaveImportedConfig={(nextCfg) => persistWebConfig(nextCfg)}
              onOpenManualApiConfig={() => setConfigModal({ open: true, tab: 'providers', importText: '' })}
              onOpenLegal={(tab) => setLegalModal({ open: true, tab: tab || 'privacy' })}
              onSkipSetup={() => {
                setSetupDismissed(true);
                crootSetLocal(SETUP_DISMISSED_KEY, true);
              }}
              onNotify={(msg, kind) => crootToast(msg, kind)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="workspace-stage"
            className="stage-shell workspace-stage"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          >
            <a href="#input-prompt" className="skip-link">
              {tr(lang, 'skipToChat')}
            </a>

            <WorkspaceHeader
              config={config}
              sidebarOpen={sidebarOpen}
              isBusy={isBusy}
              canCompact={canCompactActive}
              onToggleSidebar={() => setSidebarOpen((v) => !v)}
              onSelectMode={handleSelectMode}
              onCompactSession={handleCompactSession}
              onOpenConfig={() => setConfigModal({ open: true, tab: 'sync', importText: '' })}
            />

            <div className="app-layout">
              <SessionSidebar
                config={config}
                activeModelId={activeModelId}
                activeEndpointUrl={activeEndpointUrl}
                sessionUsage={sessionTokenTotals}
                sessions={sessionState.sessions}
                activeSessionId={activeSession.id}
                busySessionId={busySessionId}
                defaultProvider={activeProvider}
                statusLabel={statusBadgeText}
                corsSupported={corsStatus.supported}
                autoFailover={config.auto_failover !== false}
                language={lang}
                sidebarOpen={sidebarOpen}
                onSelectSession={(id) => {
                  setSessionState((prev) => ({ ...prev, activeId: id }));
                  if (typeof window !== 'undefined' && window.innerWidth <= 820) {
                    setSidebarOpen(false);
                  }
                }}
                onNewSession={handleNewSession}
                onTogglePinSession={handleTogglePinSession}
                onRenameSession={handleRenameSession}
                onDeleteSession={handleDeleteSession}
                onExportSession={handleExportSessionMd}
                onSelectProviderModel={handleSelectProviderModel}
                onOpenConfig={(tab) => setConfigModal({ open: true, tab: tab || 'sync', importText: '' })}
                onOpenLegal={(tab) => {
                  setLegalModal({ open: true, tab: tab || 'privacy' });
                  if (typeof window !== 'undefined' && window.innerWidth <= 820) {
                    setSidebarOpen(false);
                  }
                }}
                onCloseSidebar={() => setSidebarOpen(false)}
              />

              <ChatStage
                activeSession={activeSession}
                activeProvider={activeProvider}
                activeModelId={activeModelId}
                activeEndpointUrl={activeEndpointUrl}
                sessionUsage={sessionTokenTotals}
                corsNotice={!corsStatus.supported ? corsStatus.reason : ''}
                promptText={promptText}
                attachments={attachments}
                isBusy={isBusy}
                isActiveSessionBusy={isActiveSessionBusy}
                streamingDraft={streamingDraft}
                busyStatus={busyStatus}
                elapsedSeconds={elapsedSeconds}
                language={lang}
                onPromptChange={setPromptText}
                onAttachFiles={handleAttachFiles}
                onDropLontarFile={handleDropLontarFile}
                onRemoveAttachment={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
                onEditMessage={handleEditMessage}
                onRegenerateMessage={handleRegenerateMessage}
                onDeleteMessage={handleDeleteMessage}
                onSubmitPrompt={handleSubmitPrompt}
                onStopGeneration={handleStopGeneration}
                onOpenSyncModal={(tab) => setConfigModal({ open: true, tab: tab || 'sync', importText: '' })}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Suspense fallback={null}>
        <ConfigModal
          open={configModal.open}
          initialTab={configModal.tab}
          initialImportText={configModal.importText || ''}
          config={config}
          onClose={() => setConfigModal((prev) => ({ ...prev, open: false, importText: '' }))}
          onSaveConfig={(nextCfg, shouldClose) => {
            persistWebConfig(nextCfg);
            if (shouldClose) setConfigModal((prev) => ({ ...prev, open: false, importText: '' }));
          }}
          onClearAllKeys={() => {
            const empty = createEmptyWebConfig();
            empty.language = lang;
            empty.auto_failover = config.auto_failover !== false;
            setConfig(empty);
            crootSetLocal(CONFIG_V2_KEY, empty);
            crootSetLocal(CONFIG_LEGACY_KEY, null);
            crootToast('Seluruh API key lokal browser dibersihkan.', 'success');
          }}
          onExportSessionsBackup={handleExportSessionsBackup}
          onRestoreSessionsBackup={handleRestoreSessionsBackup}
          onClearSessionsOnly={handleClearSessionsOnly}
          onNotify={(msg, kind) => crootToast(msg, kind)}
        />
        <LegalModal
          open={legalModal.open}
          initialTab={legalModal.tab}
          onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
          onWipeAllData={handleWipeAllBrowserData}
        />
      </Suspense>

      {!showFirstRunSetup && (
        <TokenConfirmDialog
          message={tokenDialog.message}
          onCancel={() => setTokenDialog({ message: '', onConfirm: null })}
          onConfirm={() => tokenDialog.onConfirm?.()}
        />
      )}
    </MotionConfig>
  );
}
