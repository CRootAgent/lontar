import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { animate, stagger } from 'animejs';
import { motion, useReducedMotion } from 'motion/react';
import { computeAttachmentStats } from '../core/attachments';
import { tr } from '../core/i18n';
import MarkdownContent from './MarkdownContent';

const LONTAR_ASCII_ROWS = [
  '  ██        ▄██▄',
  '  ██          ▀██▄',
  '  ██            ▀██▄',
  '  ██              ███',
  '  ██            ▄██▀',
  '▄▄██████      ▄██▀    ▄█▄',
  '▀▀▀▀▀▀▀▀    ▀▀▀▀      ▀▀▀',
];

const FILE_ACCEPT =
  '.txt,.md,.markdown,.json,.toml,.yaml,.yml,.csv,.tsv,.log,.js,.mjs,.jsx,.ts,.tsx,.rs,.py,.kt,.java,.go,.c,.cpp,.h,.css,.html,.xml,.svg,.sql,.sh,.docx,.pdf,.png,.jpg,.jpeg,.webp,.gif';

const WINDOW_STEP = 50;

const MessageRow = memo(function MessageRow({ msg, language, onCopy, isCopied }) {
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
        <button type="button" className="msg-copy-btn" onClick={onCopy}>
          {isCopied ? tr(language, 'copiedBtn') : tr(language, 'copyBtn')}
        </button>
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
  corsNotice,
  promptText,
  attachments,
  isBusy,
  streamingDraft,
  busyStatus,
  elapsedSeconds,
  language = 'id',
  onPromptChange,
  onAttachFiles,
  onRemoveAttachment,
  onSubmitPrompt,
  onStopGeneration,
  onOpenSyncModal,
}) {
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const asciiRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const [copiedMsgKey, setCopiedMsgKey] = useState('');
  const [visibleCount, setVisibleCount] = useState(WINDOW_STEP);

  const messages = activeSession?.messages || [];
  useEffect(() => {
    setVisibleCount(WINDOW_STEP);
  }, [activeSession?.id]);

  const hiddenCount = Math.max(0, messages.length - visibleCount);
  const visibleMessages = useMemo(
    () => (hiddenCount > 0 ? messages.slice(-visibleCount) : messages),
    [messages, visibleCount, hiddenCount]
  );
  const stats = computeAttachmentStats(attachments, promptText);

  useEffect(() => {
    if (messages.length === 0 && asciiRef.current && !prefersReducedMotion) {
      const rows = asciiRef.current.querySelectorAll('.welcome-ascii-row');
      if (rows.length) {
        const anim = animate(rows, {
          opacity: [0.35, 1],
          translateX: [-6, 0],
          delay: stagger(38),
          duration: 280,
          ease: 'outQuad',
        });
        return () => {
          if (anim && typeof anim.revert === 'function') anim.revert();
        };
      }
    }
    return undefined;
  }, [messages.length, prefersReducedMotion]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion || isBusy ? 'auto' : 'smooth',
    });
  }, [messages.length, isBusy, streamingDraft?.content, streamingDraft?.thinking, prefersReducedMotion]);

  const handleCopyMessage = async (msg, key) => {
    try {
      await navigator.clipboard.writeText(msg.content || '');
      setCopiedMsgKey(key);
      setTimeout(() => setCopiedMsgKey(''), 1600);
    } catch {
      // Ignore clipboard failures in restricted frames.
    }
  };

  return (
    <main className="chat-workspace">
      {corsNotice && (
        <div id="cors-warning-banner" className="notice-banner" role="status">
          {corsNotice}
        </div>
      )}

      {messages.length > 0 && <h1 className="sr-only">Lontar Web</h1>}

      <div id="chat-messages" className="chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <section className="welcome-box">
            <pre ref={asciiRef} className="welcome-ascii" aria-label="Logo ASCII Lontar">
              {LONTAR_ASCII_ROWS.map((row, i) => (
                <span key={i} className="welcome-ascii-row">
                  {row}
                </span>
              ))}
            </pre>
            <h1>{tr(language, 'welcomeTitle')}</h1>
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
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => onOpenSyncModal('prefs')}
              >
                {tr(language, 'tabPrefs')}
              </button>
            </div>
          </section>
        ) : (
          <>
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
                  isCopied={copiedMsgKey === msgKey}
                  onCopy={() => handleCopyMessage(msg, msgKey)}
                />
              );
            })}
          </>
        )}

        {isBusy && (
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

      <div className="chat-input-container">
        {attachments.length > 0 && (
          <div id="attachment-strip" className="attachment-strip" aria-label="Berkas terlampir">
            {attachments.map((att) => (
              <div key={att.id} className="attachment-chip">
                <span className="att-kind-badge">{att.kind.toUpperCase()}</span>
                <span>
                  {att.name} (
                  {att.kind === 'image'
                    ? 'IMG'
                    : `~${Math.ceil((att.text?.length || 0) / 4)} tok`}
                  )
                </span>
                <button
                  type="button"
                  className="attachment-remove"
                  aria-label={`Hapus lampiran ${att.name}`}
                  onClick={() => onRemoveAttachment(att.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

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
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length) onAttachFiles(files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            id="btn-attach-file"
            className="btn btn-ghost"
            title={tr(language, 'attachAria')}
            onClick={() => fileInputRef.current?.click()}
          >
            + {tr(language, 'btnPickFile').split(' ')[0]}
          </button>

          <label htmlFor="input-prompt" className="sr-only">
            Masukkan pesan prompt
          </label>
          <textarea
            id="input-prompt"
            className="chat-textarea"
            placeholder={tr(language, 'promptPlaceholder')}
            rows={2}
            value={promptText}
            onChange={(e) => onPromptChange(e.target.value)}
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

          {isBusy ? (
            <button
              type="button"
              id="btn-stop"
              className="btn btn-danger-outline"
              onClick={onStopGeneration}
            >
              {tr(language, 'stopBtn')}
            </button>
          ) : (
            <motion.button
              type="submit"
              id="btn-send"
              className="btn btn-primary"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            >
              {tr(language, 'sendBtn')}
            </motion.button>
          )}
        </form>

        <div className="input-meta">
          <span>{tr(language, 'metaHint')}</span>
          <span id="token-estimate" className="tabular">
            {tr(language, 'charCount', {
              chars: stats.chars.toLocaleString('id-ID'),
              tokens: stats.estimatedTokens.toLocaleString('id-ID'),
            })}
          </span>
        </div>
      </div>
    </main>
  );
}
