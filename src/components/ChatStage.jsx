import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { computeAttachmentStats, formatAttachmentSize } from '../core/attachments';
import { tr } from '../core/i18n';
import LontarLogo from './LontarLogo';
import MarkdownContent from './MarkdownContent';

const WELCOME_GREETINGS = {
  id: [
    'Mau bangun apa hari ini?',
    'Ada kode atau dokumen yang perlu dibedah?',
    'Siap merancang langkah berikutnya?',
    'Mulai dari ide singkat atau lampirkan berkas.',
  ],
  en: [
    'What are we building today?',
    'Got code or a document to inspect?',
    'Ready to map out your next step?',
    'Start with a quick idea or attach a file.',
  ],
};

function pickGreeting(lang, seed) {
  const pool = WELCOME_GREETINGS[lang === 'en' ? 'en' : 'id'];
  const s = String(seed || 'lontar');
  let hash = 0;
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) | 0;
  }
  return pool[Math.abs(hash) % pool.length];
}

const FILE_ACCEPT =
  'image/*,video/*,audio/*,.docx,.pdf,.txt,.md,.markdown,.json,.toml,.yaml,.yml,.csv,.tsv,.log,.js,.mjs,.jsx,.ts,.tsx,.rs,.py,.kt,.java,.go,.c,.cpp,.h,.css,.html,.xml,.svg,.sql,.sh';

const WINDOW_STEP = 50;

const SPEECH_LOCALE_MAP = {
  id: 'id-ID',
  en: 'en-US',
  zh: 'zh-CN',
  es: 'es-ES',
  hi: 'hi-IN',
  ar: 'ar-SA',
  pt: 'pt-BR',
  ru: 'ru-RU',
  ja: 'ja-JP',
  fr: 'fr-FR',
  de: 'de-DE',
  ko: 'ko-KR',
};

function stripMarkdownForSpeech(raw) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' blok kode ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_>~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MessageRow = memo(function MessageRow({
  msg,
  language,
  isBusy,
  onCopy,
  onEdit,
  onRegenerate,
  onDelete,
  onToggleSpeak,
  isSpeaking,
  isCopied,
}) {
  const durationLabel =
    msg.durationMs > 0
      ? (() => {
          const secs = msg.durationMs / 1000;
          const outTok = Number(msg.usage?.completionTokens || 0);
          const tps = secs >= 0.25 && outTok > 0 ? ` · ${Math.round(outTok / secs)} tok/s` : '';
          return `${secs.toFixed(1)}s${tps}`;
        })()
      : '';
  return (
    <article
      className={`msg-row ${msg.role === 'user' ? 'user' : 'assistant'} ${
        msg.isError ? 'error' : ''
      }`}
    >
      <div className="msg-header">
        <span className="msg-sender">
          {msg.role === 'user'
            ? tr(language, 'you')
            : msg.isError
              ? tr(language, 'errorLabel')
              : 'Lontar'}
        </span>
        {msg.model && <span className="msg-model">[{msg.model}]</span>}
        {msg.usage?.totalTokens > 0 && (
          <span
            className="msg-usage-badge tabular"
            title={`Input: ${msg.usage.promptTokens || 0}, Output: ${msg.usage.completionTokens || 0}`}
          >
            {msg.usage.estimated ? '~' : ''}
            {Number(msg.usage.totalTokens).toLocaleString(language === 'en' ? 'en-US' : 'id-ID')} tok (↑
            {msg.usage.promptTokens || 0} ↓{msg.usage.completionTokens || 0})
            {durationLabel ? ` · ${durationLabel}` : ''}
          </span>
        )}
        {!msg.usage?.totalTokens && durationLabel && (
          <span className="msg-usage-badge tabular">{durationLabel}</span>
        )}
        {msg.failedOverFrom && (
          <span className="msg-failover-badge">
            {tr(language, 'failoverTag', { from: msg.failedOverFrom })}
          </span>
        )}
        {msg.timestamp && (
          <span className="msg-time tabular">
            {new Date(msg.timestamp).toLocaleTimeString(
              language === 'en' ? 'en-US' : 'id-ID',
              { hour: '2-digit', minute: '2-digit' }
            )}
          </span>
        )}
        <div className="msg-actions">
          {msg.role === 'user' && onEdit && (
            <button
              type="button"
              className="msg-action-btn"
              disabled={isBusy}
              onClick={onEdit}
            >
              {tr(language, 'editMsgBtn')}
            </button>
          )}
          {msg.role === 'assistant' && onRegenerate && (
            <button
              type="button"
              className="msg-action-btn"
              disabled={isBusy}
              onClick={onRegenerate}
            >
              {msg.isError ? tr(language, 'retryBtn') : tr(language, 'regenerateBtn')}
            </button>
          )}
          {msg.role === 'assistant' && onToggleSpeak && (
            <button
              type="button"
              className={`msg-action-btn ${isSpeaking ? 'speaking' : ''}`}
              onClick={onToggleSpeak}
            >
              {isSpeaking ? tr(language, 'stopSpeakBtn') : tr(language, 'speakBtn')}
            </button>
          )}
          <button type="button" className="msg-copy-btn" onClick={onCopy}>
            {isCopied ? tr(language, 'copiedBtn') : tr(language, 'copyBtn')}
          </button>
          {onDelete && (
            <button
              type="button"
              className="msg-action-btn msg-action-danger"
              disabled={isBusy}
              aria-label={tr(language, 'deleteMsgBtn')}
              title={tr(language, 'deleteMsgBtn')}
              onClick={onDelete}
            >
              ×
            </button>
          )}
        </div>
      </div>
      <MarkdownContent
        text={msg.content}
        thinking={msg.thinking || ''}
        language={language}
      />
    </article>
  );
});

export default function ChatStage({
  activeSession,
  activeProvider,
  activeModelId,
  activeEndpointUrl = '',
  sessionUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
  corsNotice,
  promptText,
  attachments,
  isBusy,
  isActiveSessionBusy = false,
  streamingDraft,
  busyStatus,
  elapsedSeconds,
  language = 'id',
  onPromptChange,
  onAttachFiles,
  onDropLontarFile,
  onRemoveAttachment,
  onEditMessage,
  onRegenerateMessage,
  onDeleteMessage,
  onSubmitPrompt,
  onStopGeneration,
  onOpenSyncModal,
}) {
  const messagesScrollRef = useRef(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const dragCounterRef = useRef(0);
  const pinnedToBottomRef = useRef(true);
  const prefersReducedMotion = useReducedMotion();
  const [copiedMsgKey, setCopiedMsgKey] = useState('');
  const [speakingMsgKey, setSpeakingMsgKey] = useState('');
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);
  const [visibleCount, setVisibleCount] = useState(WINDOW_STEP);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const canVoiceInput =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const canSpeak =
    typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined';

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleToggleVoiceInput = () => {
    if (!canVoiceInput) return;
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }
    const RecCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!RecCtor) return;
    const rec = new RecCtor();
    rec.lang = SPEECH_LOCALE_MAP[language] || 'id-ID';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const transcript = Array.from(event.results || [])
        .map((r) => r[0]?.transcript || '')
        .join(' ')
        .trim();
      if (transcript) {
        onPromptChange((prev) => (prev ? `${prev.trimEnd()} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleToggleSpeak = (msg, key) => {
    if (!canSpeak) return;
    const synth = window.speechSynthesis;
    if (speakingMsgKey === key) {
      synth.cancel();
      setSpeakingMsgKey('');
      return;
    }
    synth.cancel();
    const spoken = stripMarkdownForSpeech(msg.content);
    if (!spoken) return;
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = SPEECH_LOCALE_MAP[language] || 'id-ID';
    utter.onend = () => setSpeakingMsgKey('');
    utter.onerror = () => setSpeakingMsgKey('');
    setSpeakingMsgKey(key);
    synth.speak(utter);
  };

  const messages = activeSession?.messages || [];
  useEffect(() => {
    setVisibleCount(WINDOW_STEP);
    pinnedToBottomRef.current = true;
    setShowScrollBottom(false);
  }, [activeSession?.id]);

  useEffect(() => {
    if (!promptText && textareaRef.current) {
      textareaRef.current.style.height = '';
    }
  }, [promptText]);

  const hiddenCount = Math.max(0, messages.length - visibleCount);
  const visibleMessages = useMemo(
    () => (hiddenCount > 0 ? messages.slice(-visibleCount) : messages),
    [messages, visibleCount, hiddenCount]
  );

  const stats = computeAttachmentStats(attachments, promptText);

  useEffect(() => {
    if (!pinnedToBottomRef.current) return;
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion || isActiveSessionBusy ? 'auto' : 'smooth',
    });
  }, [
    messages.length,
    isActiveSessionBusy,
    streamingDraft?.content,
    streamingDraft?.thinking,
    prefersReducedMotion,
  ]);

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 84;
    pinnedToBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom && (messages.length > 0 || isActiveSessionBusy));
  };

  const jumpToBottom = () => {
    pinnedToBottomRef.current = true;
    setShowScrollBottom(false);
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  const handleCopyMessage = async (msg, key) => {
    try {
      await navigator.clipboard.writeText(msg.content || '');
      setCopiedMsgKey(key);
      setTimeout(() => setCopiedMsgKey(''), 1600);
    } catch {
      // Ignore clipboard failures in restricted frames.
    }
  };

  const handleFilesSelected = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length) onAttachFiles(files);
    e.target.value = '';
  };

  const hasDraggedFiles = (e) => {
    const types = e.dataTransfer?.types;
    return Boolean(types && Array.from(types).includes('Files'));
  };

  const handleDragEnter = (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    if (!hasDraggedFiles(e) && !isDragOver) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setIsDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (!files.length) return;
    const lontarBundleFile = files.find((f) => String(f.name || '').toLowerCase().endsWith('.lontar'));
    if (lontarBundleFile && onDropLontarFile) {
      onDropLontarFile(lontarBundleFile);
      const rest = files.filter((f) => f !== lontarBundleFile);
      if (rest.length) onAttachFiles(rest);
      return;
    }
    onAttachFiles(files);
  };

  return (
    <main
      className={`chat-workspace ${isDragOver ? 'drag-active' : ''}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDragOver && (
        <div className="chat-drop-overlay" aria-live="polite">
          <div className="chat-drop-card">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span>{tr(language, 'dropFilesHint')}</span>
          </div>
        </div>
      )}
      {corsNotice && (
        <div id="cors-warning-banner" className="notice-banner" role="status">
          {corsNotice}
        </div>
      )}

      {messages.length > 0 && <h1 className="sr-only">Lontar Web</h1>}

      <div
        id="chat-messages"
        ref={messagesScrollRef}
        className="chat-messages"
        aria-live="polite"
        onScroll={handleMessagesScroll}
      >
        <AnimatePresence mode="wait">
          {messages.length === 0 ? (
            <motion.section
              key={`welcome-${activeSession?.id || 'empty'}`}
              className="welcome-box"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -10 }}
              transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="welcome-brand-emblem">
                <LontarLogo size={42} />
              </div>
              <h1>{pickGreeting(language, activeSession?.id)}</h1>
              <p>{tr(language, 'welcomeDesc')}</p>
              <div className="welcome-actions">
                <button
                  type="button"
                  id="welcome-open-sync"
                  className="btn btn-primary"
                  onClick={() => onOpenSyncModal('sync')}
                >
                  {tr(language, 'btnImportLontar')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => onOpenSyncModal('providers')}
                >
                  {tr(language, 'btnConfigApi')}
                </button>
              </div>
            </motion.section>
          ) : (
            <motion.div
              key="messages-feed"
              className="chat-messages-feed"
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className="btn btn-outline btn-load-older"
                  onClick={() => setVisibleCount((prev) => prev + WINDOW_STEP)}
                >
                  Muat {Math.min(WINDOW_STEP, hiddenCount)} pesan sebelumnya ({hiddenCount} tersembunyi)
                </button>
              )}
              {visibleMessages.map((msg, idx) => {
                const msgKey = msg.id || `${msg.timestamp || idx}-${idx}`;
                return (
                  <MessageRow
                    key={msgKey}
                    msg={msg}
                    language={language}
                    isBusy={isBusy}
                    isCopied={copiedMsgKey === msgKey}
                    onCopy={() => handleCopyMessage(msg, msgKey)}
                    onEdit={
                      msg.role === 'user' && onEditMessage && msg.id
                        ? () => onEditMessage(msg.id)
                        : undefined
                    }
                    onRegenerate={
                      msg.role === 'assistant' && onRegenerateMessage && msg.id
                        ? () => onRegenerateMessage(msg.id)
                        : undefined
                    }
                    onToggleSpeak={
                      msg.role === 'assistant' && !msg.isError && canSpeak
                        ? () => handleToggleSpeak(msg, msgKey)
                        : undefined
                    }
                    isSpeaking={speakingMsgKey === msgKey}
                    onDelete={
                      onDeleteMessage && msg.id ? () => onDeleteMessage(msg.id) : undefined
                    }
                  />
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {isActiveSessionBusy && (
          <div className="msg-row assistant streaming-row" role="status" aria-live="polite">
            <div className="msg-header">
              <span className="msg-sender">Lontar</span>
              <span className="msg-model tabular">
                [{streamingDraft?.model || activeModelId} / {streamingDraft?.providerId || activeProvider}]
              </span>
              <span className="msg-time tabular">{elapsedSeconds.toFixed(1)}s</span>
            </div>
            {streamingDraft?.content || streamingDraft?.thinking ? (
              <MarkdownContent
                text={streamingDraft.content}
                thinking={streamingDraft.thinking}
                streaming
                language={language}
              />
            ) : (
              <div className="msg-content stream-status-line">
                <span className="pulse-dot" aria-hidden="true" />
                <span>{busyStatus || tr(language, 'connecting', { provider: activeProvider, model: activeModelId })}</span>
              </div>
            )}
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {showScrollBottom && (
        <button
          type="button"
          id="btn-scroll-bottom"
          className="scroll-bottom-fab"
          aria-label={tr(language, 'scrollToBottom')}
          title={tr(language, 'scrollToBottom')}
          onClick={jumpToBottom}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19" />
            <polyline points="19 12 12 19 5 12" />
          </svg>
        </button>
      )}

      <AnimatePresence>
        {messages.length === 0 && (
          <motion.div
            className="welcome-bottom-glow"
            aria-hidden="true"
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </AnimatePresence>

      <div className="chat-input-container">
        <AnimatePresence>
          {attachments.length > 0 && (
            <motion.div
              id="attachment-strip"
              className="attachment-strip"
              aria-label="Berkas terlampir"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: 4 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {attachments.map((att) => {
                const metaDetail =
                  att.kind === 'image' || att.kind === 'audio' || att.kind === 'video'
                    ? `${att.kind.toUpperCase()} · ${formatAttachmentSize(att.size)}`
                    : `${att.kind.toUpperCase()} · ~${Math.ceil((att.text?.length || 0) / 4)} tok`;
                return (
                  <div key={att.id} className="attachment-chip attachment-card">
                    <div className="att-preview-box">
                      {att.kind === 'image' && att.base64 ? (
                        <img
                          src={`data:${att.mimeType};base64,${att.base64}`}
                          alt={att.name}
                          className="att-thumb-img"
                        />
                      ) : (
                        <span className="att-kind-badge">{att.kind.toUpperCase()}</span>
                      )}
                    </div>
                    <div className="att-meta-col">
                      <span className="att-file-name" title={att.name}>
                        {att.name}
                      </span>
                      <span className="att-file-sub tabular">{metaDetail}</span>
                    </div>
                    <button
                      type="button"
                      className="attachment-remove"
                      aria-label={`Hapus lampiran ${att.name}`}
                      onClick={() => onRemoveAttachment(att.id)}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        <form
          id="chat-form"
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitPrompt();
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            id="file-input"
            className="sr-only"
            multiple
            accept={FILE_ACCEPT}
            onChange={handleFilesSelected}
          />

          <button
            type="button"
            id="btn-attach-file"
            className="btn btn-icon attach-plus-btn"
            aria-label={tr(language, 'attachAria')}
            title={tr(language, 'attachAria')}
            onClick={() => fileInputRef.current?.click()}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>

          <label htmlFor="input-prompt" className="sr-only">
            Masukkan pesan prompt
          </label>
          <textarea
            ref={textareaRef}
            id="input-prompt"
            className="chat-textarea"
            placeholder={tr(language, 'promptPlaceholder')}
            rows={1}
            value={promptText}
            onChange={(e) => {
              onPromptChange(e.target.value);
              const el = e.target;
              el.style.height = 'auto';
              el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
            }}
            onPaste={(e) => {
              const pastedFiles = Array.from(e.clipboardData?.files || []);
              if (pastedFiles.length > 0) {
                e.preventDefault();
                onAttachFiles(pastedFiles);
              }
            }}
            onKeyDown={(e) => {
              const isTouchDevice =
                typeof window !== 'undefined' &&
                window.matchMedia?.('(pointer: coarse)')?.matches;
              if (e.key === 'Enter' && !e.shiftKey && !isTouchDevice && !e.nativeEvent?.isComposing) {
                e.preventDefault();
                onSubmitPrompt();
              }
            }}
          />

          {canVoiceInput && !isBusy && (
            <button
              type="button"
              id="btn-voice-input"
              className={`btn btn-icon voice-mic-btn ${isListening ? 'listening' : ''}`}
              aria-label={isListening ? tr(language, 'voiceStopAria') : tr(language, 'voiceStartAria')}
              title={isListening ? tr(language, 'voiceStopAria') : tr(language, 'voiceStartAria')}
              onClick={handleToggleVoiceInput}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" />
                <line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            </button>
          )}

          {isBusy ? (
            <button
              type="button"
              id="btn-stop"
              className="btn-send-arrow btn-send-stop"
              aria-label={tr(language, 'stopBtn')}
              title={tr(language, 'stopBtn')}
              onClick={onStopGeneration}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2.5" />
              </svg>
            </button>
          ) : (
            <motion.button
              type="submit"
              id="btn-send"
              className="btn-send-arrow"
              aria-label={tr(language, 'sendBtn')}
              title={tr(language, 'sendBtn')}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="12" y1="19" x2="12" y2="5" />
                <polyline points="5 12 12 5 19 12" />
              </svg>
            </motion.button>
          )}
        </form>

        <div className="input-meta">
          <span className="input-meta-hint">
            {activeEndpointUrl ? `${activeEndpointUrl} · ` : ''}
            {tr(language, 'metaHint')}
          </span>
          <span id="token-estimate" className="tabular">
            {tr(language, 'charCount', {
              chars: stats.chars.toLocaleString('id-ID'),
              tokens: stats.estimatedTokens.toLocaleString('id-ID'),
            })}
            {sessionUsage?.totalTokens > 0
              ? ` · ${tr(language, 'tokenSessionTotal', {
                  total: sessionUsage.totalTokens.toLocaleString('id-ID'),
                  prompt: sessionUsage.promptTokens.toLocaleString('id-ID'),
                  completion: sessionUsage.completionTokens.toLocaleString('id-ID'),
                })}`
              : ''}
          </span>
        </div>
      </div>
    </main>
  );
}
