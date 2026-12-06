import {
  BUILTIN_DEFAULTS,
  canonicalProviderName,
  normalizeCustomBaseUrl,
  normalizeOllamaUrl,
} from './storage.js';
import { getAiReplyDirective, normalizeLanguageCode } from './i18n.js';

export const MODE_SYSTEM_PROMPTS = {
  build:
    'Anda adalah asisten coding Lontar (mode Build). Berikan solusi kode akurat, surgical, dan ringkas sesuai konteks pengguna.',
  plan:
    'Anda adalah asisten arsitektur Lontar (mode Plan). Susun analisis teknis, daftar berkas terdampak, dan trade-off tanpa mengarang fakta.',
  study:
    'Anda adalah asisten riset & dokumen Lontar (mode Study). Jelaskan isi berkas lampiran terstruktur, sertakan kutipan sumber, dan hindari spekulasi.',
};

export function checkBrowserCorsSupport(
  providerId,
  customBaseUrl = null,
  pageProtocol = typeof window !== 'undefined' ? window.location.protocol : 'https:'
) {
  const canon = canonicalProviderName(providerId);
  if (canon === 'deepseek') {
    return {
      supported: false,
      badge: 'CLI / Android',
      reason:
        'DeepSeek memblokir permintaan CORS langsung dari browser. Gunakan CLI atau Android lewat ekspor paket lontar1.',
    };
  }
  const effectiveUrl =
    canon === 'ollama'
      ? normalizeOllamaUrl(customBaseUrl || BUILTIN_DEFAULTS.ollama.base_url)
      : String(customBaseUrl || '').trim();
  const isHttps = String(pageProtocol || '').startsWith('https');
  if (isHttps && effectiveUrl.toLowerCase().startsWith('http://')) {
    return {
      supported: false,
      badge: canon === 'ollama' ? 'CLI / Lokal' : 'CLI / HTTP Lokal',
      reason:
        'Browser memblokir panggilan HTTP tidak terenkripsi (localhost/LAN) dari halaman HTTPS. Jalankan Web secara lokal atau gunakan CLI / Android.',
    };
  }
  return { supported: true, badge: 'Siap Browser', reason: '' };
}

export function buildSystemPrompt(mode = 'build', language = 'id') {
  const base = MODE_SYSTEM_PROMPTS[mode] || MODE_SYSTEM_PROMPTS.build;
  const directive = getAiReplyDirective(normalizeLanguageCode(language));
  return `${base}\n${directive}`;
}

export function splitThinkingAndContent(rawText) {
  const src = String(rawText || '');
  if (!src.includes('<think>')) {
    return { thinking: '', content: src.trim() };
  }
  const thinkingParts = [];
  let remainder = '';
  let cursor = 0;

  while (cursor < src.length) {
    const start = src.indexOf('<think>', cursor);
    if (start === -1) {
      remainder += src.slice(cursor);
      break;
    }
    remainder += src.slice(cursor, start);
    const bodyStart = start + 7;
    const end = src.indexOf('</think>', bodyStart);
    if (end === -1) {
      thinkingParts.push(src.slice(bodyStart).trim());
      cursor = src.length;
      break;
    }
    thinkingParts.push(src.slice(bodyStart, end).trim());
    cursor = end + 8;
  }

  return {
    thinking: thinkingParts.filter(Boolean).join('\n\n'),
    content: remainder.trim(),
  };
}

class ThinkStreamFilter {
  constructor() {
    this.inThink = false;
    this.pending = '';
    this.visible = '';
    this.thinking = '';
  }

  pushText(chunk) {
    if (!chunk) return;
    this.pending += chunk;
    this.drain(false);
  }

  pushReasoning(chunk) {
    if (chunk) this.thinking += chunk;
  }

  flush() {
    this.drain(true);
    return {
      content: this.visible.trim(),
      thinking: this.thinking.trim(),
    };
  }

  snapshot() {
    return {
      content: this.visible.trimStart(),
      thinking: this.thinking.trim(),
    };
  }

  drain(eof) {
    const openTag = '<think>';
    const closeTag = '</think>';
    while (this.pending.length > 0) {
      if (this.inThink) {
        const endIdx = this.pending.indexOf(closeTag);
        if (endIdx !== -1) {
          this.thinking += this.pending.slice(0, endIdx);
          this.pending = this.pending.slice(endIdx + closeTag.length);
          this.inThink = false;
          continue;
        }
        if (eof) {
          this.thinking += this.pending;
          this.pending = '';
          break;
        }
        const keep = tailMatchLength(this.pending, closeTag);
        if (keep < this.pending.length) {
          this.thinking += this.pending.slice(0, this.pending.length - keep);
          this.pending = this.pending.slice(this.pending.length - keep);
        }
        break;
      } else {
        const startIdx = this.pending.indexOf(openTag);
        if (startIdx !== -1) {
          this.visible += this.pending.slice(0, startIdx);
          this.pending = this.pending.slice(startIdx + openTag.length);
          this.inThink = true;
          continue;
        }
        if (eof) {
          this.visible += this.pending;
          this.pending = '';
          break;
        }
        const keep = tailMatchLength(this.pending, openTag);
        if (keep < this.pending.length) {
          this.visible += this.pending.slice(0, this.pending.length - keep);
          this.pending = this.pending.slice(this.pending.length - keep);
        }
        break;
      }
    }
  }
}

function tailMatchLength(str, tag) {
  const maxCheck = Math.min(str.length, tag.length - 1);
  for (let len = maxCheck; len >= 1; len -= 1) {
    if (str.endsWith(tag.slice(0, len))) return len;
  }
  return 0;
}

async function parseJsonOrThrow(res, providerLabel) {
  const raw = typeof res.text === 'function' ? await res.text() : '';
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  } else if (typeof res.json === 'function') {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const snippet = raw ? raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) : '';
    const detail = data?.error?.message || snippet || `HTTP ${res.status}`;
    const err = new Error(`${providerLabel} HTTP ${res.status}: ${detail}`);
    err.status = res.status;
    throw err;
  }
  if (!data) {
    throw new Error(`${providerLabel} mengembalikan respons non-JSON (HTTP ${res.status}).`);
  }
  return data;
}

export function sanitizeHistoryTurns(messages, options = {}) {
  const maxTurns = Number(options.maxTurns) || 24;
  const maxChars = Number(options.maxChars) || 48000;
  const filtered = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && !m.isError && !m.isUiNotice && (m.role === 'user' || m.role === 'assistant' || m.role === 'model'))
    .slice(-maxTurns);

  const bounded = [];
  let usedChars = 0;
  for (let i = filtered.length - 1; i >= 0; i -= 1) {
    const item = filtered[i];
    const len = String(item.content || '').length;
    if (bounded.length > 0 && usedChars + len > maxChars) break;
    bounded.unshift(item);
    usedChars += len;
  }

  const firstUserIdx = bounded.findIndex((m) => m.role === 'user');
  if (firstUserIdx === -1) return [];
  return bounded.slice(firstUserIdx);
}

function buildTextContextFromAttachments(attachments = []) {
  const textDocs = attachments.filter(
    (a) => a && (a.kind === 'text' || a.kind === 'pdf' || a.kind === 'docx')
  );
  if (!textDocs.length) return '';
  return textDocs
    .map((doc) => `[Lampiran: ${doc.name} | ${doc.kind.toUpperCase()}]\n${doc.text}`)
    .join('\n\n---\n\n');
}

function combineUserPromptText(text, attachmentContext) {
  if (!attachmentContext) return text;
  return `${attachmentContext}\n\n[Pertanyaan Pengguna]\n${text}`;
}

async function consumeSseResponse(res, extractDelta, filter, onDelta) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let rawLines = '';
  let parsedAnyEvent = false;

  const processLine = (line) => {
    const clean = line.endsWith('\r') ? line.slice(0, -1) : line;
    if (!clean.startsWith('data:')) return;
    const payload = clean.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let parsed = null;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    parsedAnyEvent = true;
    const delta = extractDelta(parsed);
    if (!delta) return;
    if (delta.thinking) filter.pushReasoning(delta.thinking);
    if (delta.text) filter.pushText(delta.text);
    if (typeof onDelta === 'function' && (delta.text || delta.thinking)) {
      const snap = filter.snapshot();
      onDelta({
        text: snap.content,
        thinking: snap.thinking,
      });
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    rawLines += chunk;
    buffer += chunk;
    let nlIdx = buffer.indexOf('\n');
    while (nlIdx !== -1) {
      processLine(buffer.slice(0, nlIdx));
      buffer = buffer.slice(nlIdx + 1);
      nlIdx = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const tailLine of buffer.split('\n')) {
      processLine(tailLine);
    }
  }

  return { parsedAnyEvent, rawBody: rawLines };
}

function resolveProviderRuntime(providerId, model, config) {
  const canon = canonicalProviderName(providerId);
  const builtin = BUILTIN_DEFAULTS[canon];
  const custom = config?.custom_providers?.[canon];
  const providerCfg = config?.providers?.[canon];

  const apiKey = custom ? custom.api_key : providerCfg?.api_key;
  const rawBaseUrl = custom ? custom.base_url : providerCfg?.base_url || builtin?.base_url || '';
  const activeModel = model || custom?.model || providerCfg?.model || builtin?.model;

  return { canon, builtin, custom, providerCfg, apiKey, rawBaseUrl, activeModel };
}

export async function sendProviderChatDetailed({
  providerId,
  model,
  config,
  messages,
  attachments = [],
  mode = 'build',
  language = 'id',
  onDelta = null,
  signal = undefined,
  fetchImpl = globalThis.fetch,
}) {
  const { canon, apiKey, rawBaseUrl, activeModel } = resolveProviderRuntime(providerId, model, config);

  if (!apiKey && canon !== 'ollama') {
    throw new Error(
      `API key untuk '${canon}' belum diatur. Buka Pengaturan untuk mengisi atau mengimpor paket lontar1.`
    );
  }

  const corsCheck = checkBrowserCorsSupport(canon, rawBaseUrl);
  if (!corsCheck.supported) {
    throw new Error(corsCheck.reason);
  }

  const systemPrompt = buildSystemPrompt(mode, language);
  const attachmentText = buildTextContextFromAttachments(attachments);
  const imageAtts = attachments.filter((a) => a.kind === 'image');
  const recentHistory = sanitizeHistoryTurns(messages);
  const wantStream = typeof onDelta === 'function';

  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, 90_000);
  const onExternalAbort = () => timeoutController.abort();
  if (signal) {
    if (signal.aborted) timeoutController.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const activeSignal = timeoutController.signal;

  try {
    if (canon === 'gemini') {
      const base = (rawBaseUrl || BUILTIN_DEFAULTS.gemini.base_url).replace(/\/+$/, '');
      const endpoint = wantStream
        ? `:streamGenerateContent?alt=sse`
        : `:generateContent`;
      const url = `${base}/v1beta/models/${encodeURIComponent(activeModel)}${endpoint}`;

      const contents = recentHistory.map((m, idx) => {
        const isLast = idx === recentHistory.length - 1 && m.role === 'user';
        const parts = [
          { text: isLast ? combineUserPromptText(m.content, attachmentText) : m.content },
        ];
        if (isLast && imageAtts.length > 0) {
          for (const img of imageAtts) {
            parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
          }
        }
        return {
          role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
          parts,
        };
      });

      const res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
        }),
        signal: activeSignal,
      });

      if (res.ok && wantStream && res.body && typeof res.body.getReader === 'function') {
        const filter = new ThinkStreamFilter();
        const { parsedAnyEvent, rawBody } = await consumeSseResponse(
          res,
          (data) => {
            const parts = data?.candidates?.[0]?.content?.parts || [];
            let text = '';
            let thinking = '';
            for (const part of parts) {
              if (!part?.text) continue;
              if (part.thought) thinking += part.text;
              else text += part.text;
            }
            return text || thinking ? { text, thinking } : null;
          },
          filter,
          onDelta
        );
        const flushed = filter.flush();
        if (parsedAnyEvent && (flushed.content || flushed.thinking)) {
          return {
            content: flushed.content || flushed.thinking,
            thinking: flushed.content ? flushed.thinking : '',
            providerId: canon,
            model: activeModel,
          };
        }
        if (rawBody.trim()) {
          const data = JSON.parse(rawBody);
          const rawReply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('\n').trim() || '';
          const split = splitThinkingAndContent(rawReply);
          return {
            content: split.content || rawReply,
            thinking: split.thinking,
            providerId: canon,
            model: activeModel,
          };
        }
      }

      const data = await parseJsonOrThrow(res, 'Gemini');
      const rawReply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('\n').trim();
      if (!rawReply) throw new Error('Gemini tidak mengembalikan teks respons.');
      const split = splitThinkingAndContent(rawReply);
      return {
        content: split.content || rawReply,
        thinking: split.thinking,
        providerId: canon,
        model: activeModel,
      };
    }

    if (canon === 'anthropic') {
      const base = (rawBaseUrl || BUILTIN_DEFAULTS.anthropic.base_url).replace(/\/+$/, '');
      const url = `${base}/v1/messages`;

      const apiMessages = recentHistory.map((m, idx) => {
        const isLast = idx === recentHistory.length - 1 && m.role === 'user';
        if (!isLast || imageAtts.length === 0) {
          return {
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: isLast ? combineUserPromptText(m.content, attachmentText) : m.content,
          };
        }
        const blocks = [
          ...imageAtts.map((img) => ({
            type: 'image',
            source: { type: 'base64', media_type: img.mimeType, data: img.base64 },
          })),
          { type: 'text', text: combineUserPromptText(m.content, attachmentText) },
        ];
        return { role: 'user', content: blocks };
      });

      const payloadBody = {
        model: activeModel,
        max_tokens: 4096,
        system: systemPrompt,
        messages: apiMessages,
      };
      if (wantStream) payloadBody.stream = true;

      const res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(payloadBody),
        signal: activeSignal,
      });

      if (res.ok && wantStream && res.body && typeof res.body.getReader === 'function') {
        const filter = new ThinkStreamFilter();
        const { parsedAnyEvent, rawBody } = await consumeSseResponse(
          res,
          (data) => {
            if (data?.type === 'content_block_delta') {
              const d = data.delta || {};
              if (d.type === 'thinking_delta' && d.thinking) return { thinking: d.thinking };
              if (d.type === 'text_delta' && d.text) return { text: d.text };
              if (typeof d.text === 'string') return { text: d.text };
            }
            return null;
          },
          filter,
          onDelta
        );
        const flushed = filter.flush();
        if (parsedAnyEvent && (flushed.content || flushed.thinking)) {
          return {
            content: flushed.content || flushed.thinking,
            thinking: flushed.content ? flushed.thinking : '',
            providerId: canon,
            model: activeModel,
          };
        }
        if (rawBody.trim()) {
          const data = JSON.parse(rawBody);
          const rawReply = data?.content?.map((c) => c.text).join('\n').trim() || '';
          const split = splitThinkingAndContent(rawReply);
          return {
            content: split.content || rawReply,
            thinking: split.thinking,
            providerId: canon,
            model: activeModel,
          };
        }
      }

      const data = await parseJsonOrThrow(res, 'Anthropic');
      const rawReply = data?.content?.map((c) => c.text).join('\n').trim();
      if (!rawReply) throw new Error('Anthropic tidak mengembalikan teks respons.');
      const split = splitThinkingAndContent(rawReply);
      return {
        content: split.content || rawReply,
        thinking: split.thinking,
        providerId: canon,
        model: activeModel,
      };
    }

    // OpenAI-compatible path (Groq, OpenRouter, GitHub, SambaNova, Mistral, OpenAI, Ollama, & Custom URLs)
    const normalizedBase =
      canon === 'ollama' ? normalizeOllamaUrl(rawBaseUrl) : normalizeCustomBaseUrl(rawBaseUrl);
    if (!normalizedBase) {
      throw new Error(`Base URL untuk provider '${canon}' kosong.`);
    }

    const url = `${normalizedBase}/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const apiMessages = [
      { role: 'system', content: systemPrompt },
      ...recentHistory.map((m, idx) => {
        const isLast = idx === recentHistory.length - 1 && m.role === 'user';
        if (!isLast || imageAtts.length === 0) {
          return {
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: isLast ? combineUserPromptText(m.content, attachmentText) : m.content,
          };
        }
        return {
          role: 'user',
          content: [
            { type: 'text', text: combineUserPromptText(m.content, attachmentText) },
            ...imageAtts.map((img) => ({
              type: 'image_url',
              image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
            })),
          ],
        };
      }),
    ];

    const payloadBody = { model: activeModel, messages: apiMessages };
    if (wantStream) payloadBody.stream = true;

    const res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payloadBody),
      signal,
    });

    if (res.ok && wantStream && res.body && typeof res.body.getReader === 'function') {
      const filter = new ThinkStreamFilter();
      const { parsedAnyEvent, rawBody } = await consumeSseResponse(
        res,
        (data) => {
          const delta = data?.choices?.[0]?.delta || {};
          const text = typeof delta.content === 'string' ? delta.content : '';
          const reasoning =
            typeof delta.reasoning_content === 'string'
              ? delta.reasoning_content
              : typeof delta.reasoning === 'string'
                ? delta.reasoning
                : '';
          return text || reasoning ? { text, thinking: reasoning } : null;
        },
        filter,
        onDelta
      );
      const flushed = filter.flush();
      if (parsedAnyEvent && (flushed.content || flushed.thinking)) {
        return {
          content: flushed.content || flushed.thinking,
          thinking: flushed.content ? flushed.thinking : '',
          providerId: canon,
          model: activeModel,
        };
      }
      if (rawBody.trim()) {
        const data = JSON.parse(rawBody);
        const msg = data?.choices?.[0]?.message || {};
        const rawReply = msg.content?.trim() || '';
        const reasoning = msg.reasoning_content?.trim() || '';
        const split = splitThinkingAndContent(rawReply);
        return {
          content: split.content || rawReply,
          thinking: [reasoning, split.thinking].filter(Boolean).join('\n\n'),
          providerId: canon,
          model: activeModel,
        };
      }
    }

    const data = await parseJsonOrThrow(res, canon);
    const msg = data?.choices?.[0]?.message || {};
    const rawReply = msg.content?.trim();
    if (!rawReply) throw new Error(`Provider '${canon}' tidak mengembalikan pesan.`);
    const split = splitThinkingAndContent(rawReply);
    const reasoning = [msg.reasoning_content?.trim(), split.thinking].filter(Boolean).join('\n\n');
    return {
      content: split.content || rawReply,
      thinking: reasoning,
      providerId: canon,
      model: activeModel,
    };
  } catch (err) {
    if (timedOut) {
      throw new Error(`Permintaan ke '${canon}' melewati batas waktu (timeout 90 detik).`);
    }
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw err;
    }
    if (err instanceof TypeError && /fetch|network|cors|load failed/i.test(err.message)) {
      throw new Error(
        `Endpoint '${canon}' diblokir oleh kebijakan CORS browser atau gagal dijangkau. Ekspor paket lontar1. lalu lanjutkan lewat CLI atau Lontar Android.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }
}

export async function sendProviderChat(params) {
  const result = await sendProviderChatDetailed(params);
  return result.content;
}

export function listBrowserFailoverCandidates(primaryProviderId, primaryModel, config) {
  const candidates = [];
  const seen = new Set();

  const pushCandidate = (pid, modelOverride = null) => {
    const canon = canonicalProviderName(pid);
    if (!canon || seen.has(canon)) return;
    const { apiKey, rawBaseUrl, activeModel } = resolveProviderRuntime(canon, modelOverride, config);
    if (!apiKey && canon !== 'ollama') return;
    if (canon === 'ollama' && !config?.providers?.ollama?.base_url && !config?.providers?.ollama?.model && canon !== canonicalProviderName(primaryProviderId)) {
      return;
    }
    const cors = checkBrowserCorsSupport(canon, rawBaseUrl);
    if (!cors.supported) return;
    seen.add(canon);
    candidates.push({ providerId: canon, model: modelOverride || activeModel });
  };

  pushCandidate(primaryProviderId, primaryModel);

  const builtinOrder = ['groq', 'gemini', 'openrouter', 'sambanova', 'github', 'mistral', 'openai', 'anthropic'];
  for (const pid of builtinOrder) {
    pushCandidate(pid);
  }
  for (const customId of Object.keys(config?.custom_providers || {})) {
    pushCandidate(customId);
  }
  return candidates;
}

export function isRetryableProviderError(err) {
  if (!err || err.name === 'AbortError') return false;
  const status = Number(err.status || 0);
  if ([402, 408, 429, 500, 502, 503, 504, 529].includes(status)) return true;
  const msg = String(err.message || '');
  if (
    /quota|rate\s*limit|too many requests|overloaded|capacity|temporarily unavailable|credit|balance|not found|does not exist|cors|jaringan|fetch|non-json/i.test(
      msg
    )
  ) {
    return true;
  }
  return false;
}

export async function sendProviderChatWithFailover({
  providerId,
  model,
  config,
  messages,
  attachments = [],
  mode = 'build',
  language = 'id',
  allowFailover = true,
  onDelta = null,
  onStatus = null,
  signal = undefined,
  fetchImpl = globalThis.fetch,
}) {
  const canonPrimary = canonicalProviderName(providerId);
  const { rawBaseUrl: primaryBase } = resolveProviderRuntime(canonPrimary, model, config);
  const primaryCors = checkBrowserCorsSupport(canonPrimary, primaryBase);

  const candidates = allowFailover
    ? listBrowserFailoverCandidates(canonPrimary, model, config)
    : [{ providerId: canonPrimary, model }];

  if (!candidates.length) {
    if (!primaryCors.supported) throw new Error(primaryCors.reason);
    throw new Error(
      `API key untuk '${canonPrimary}' belum diatur. Buka Pengaturan untuk mengisi atau mengimpor paket lontar1.`
    );
  }

  let lastError = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (typeof onStatus === 'function') {
      if (i === 0) {
        onStatus({ phase: 'connecting', providerId: candidate.providerId, model: candidate.model });
      } else {
        onStatus({
          phase: 'failover',
          providerId: candidate.providerId,
          model: candidate.model,
          fromProviderId: candidates[i - 1].providerId,
        });
      }
    }
    try {
      const res = await sendProviderChatDetailed({
        providerId: candidate.providerId,
        model: candidate.model,
        config,
        messages,
        attachments,
        mode,
        language,
        onDelta,
        signal,
        fetchImpl,
      });
      return {
        ...res,
        failedOverFrom:
          candidate.providerId !== canonPrimary ? canonPrimary : null,
      };
    } catch (err) {
      lastError = err;
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      const canContinue = allowFailover && i + 1 < candidates.length && isRetryableProviderError(err);
      if (!canContinue) throw err;
    }
  }
  throw lastError || new Error('Semua penyedia AI gagal dihubungi.');
}

export async function fetchProviderModels({
  providerId,
  config,
  fetchImpl = globalThis.fetch,
  signal = undefined,
}) {
  const { canon, apiKey, rawBaseUrl } = resolveProviderRuntime(providerId, null, config);
  if (!apiKey && canon !== 'ollama') {
    throw new Error(`API key untuk '${canon}' belum diisi.`);
  }
  const cors = checkBrowserCorsSupport(canon, rawBaseUrl);
  if (!cors.supported) {
    throw new Error(cors.reason);
  }

  if (canon === 'gemini') {
    const base = (rawBaseUrl || BUILTIN_DEFAULTS.gemini.base_url).replace(/\/+$/, '');
    const res = await fetchImpl(`${base}/v1beta/models`, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal,
    });
    const data = await parseJsonOrThrow(res, 'Gemini');
    const models = (data?.models || [])
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((id) => id && /gemini|gemma/i.test(id));
    return { providerId: canon, models: Array.from(new Set(models)).sort() };
  }

  if (canon === 'anthropic') {
    const base = (rawBaseUrl || BUILTIN_DEFAULTS.anthropic.base_url).replace(/\/+$/, '');
    const res = await fetchImpl(`${base}/v1/models`, {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      signal,
    });
    const data = await parseJsonOrThrow(res, 'Anthropic');
    const models = (data?.data || []).map((m) => String(m.id || '')).filter(Boolean);
    return { providerId: canon, models: Array.from(new Set(models)).sort() };
  }

  const normalizedBase =
    canon === 'ollama' ? normalizeOllamaUrl(rawBaseUrl) : normalizeCustomBaseUrl(rawBaseUrl);
  const headers = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await fetchImpl(`${normalizedBase}/models`, {
    method: 'GET',
    headers,
    signal,
  });
  const data = await parseJsonOrThrow(res, canon);
  const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
  const models = list
    .map((m) => (typeof m === 'string' ? m : m?.id || m?.name || ''))
    .map((s) => String(s).trim())
    .filter(Boolean);
  return { providerId: canon, models: Array.from(new Set(models)).sort() };
}

export async function compactSessionHistory({
  providerId,
  model,
  config,
  messages,
  language = 'id',
  fetchImpl = globalThis.fetch,
  signal = undefined,
}) {
  const valid = (Array.isArray(messages) ? messages : []).filter(
    (m) => m && !m.isError && !m.isUiNotice && (m.role === 'user' || m.role === 'assistant')
  );
  if (valid.length <= 4) {
    return { messages: valid, usedAi: false, compactedCount: 0 };
  }
  const older = valid.slice(0, -4);
  const recentTail = valid.slice(-4);
  const transcript = older
    .map((m) => `${m.role === 'user' ? 'User' : 'Lontar'}: ${String(m.content || '').slice(0, 1200)}`)
    .join('\n\n');

  let summaryText = '';
  let usedAi = false;
  try {
    const prompt =
      language === 'en'
        ? `Summarize the following conversation history concisely cleanly preserving decisions, file names, errors, and open requirements (bullet points, max 12 lines):\n\n${transcript}`
        : `Ringkas riwayat percakapan berikut secara padat dan akurat dengan mempertahankan keputusan teknis, nama berkas, galat, dan target aktif (poin ringkas, maks 12 baris):\n\n${transcript}`;
    const res = await sendProviderChatDetailed({
      providerId,
      model,
      config,
      messages: [{ role: 'user', content: prompt }],
      attachments: [],
      mode: 'plan',
      language,
      signal,
      fetchImpl,
    });
    if (res.content) {
      summaryText = res.content.trim();
      usedAi = true;
    }
  } catch {
    // Fallback below keeps compaction deterministic even when offline or quota-limited.
  }

  if (!summaryText) {
    summaryText = older
      .slice(-8)
      .map((m) => `- ${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content || '').replace(/\s+/g, ' ').slice(0, 160)}`)
      .join('\n');
  }

  const summaryMessage = {
    id: `compact_${Date.now()}`,
    role: 'user',
    content: `[Konteks Ringkas Sesi (${older.length} pesan sebelumnya)]\n${summaryText}`,
    timestamp: new Date().toISOString(),
  };

  return {
    messages: [summaryMessage, ...recentTail],
    usedAi,
    compactedCount: older.length,
  };
}
