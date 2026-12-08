import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkBrowserCorsSupport,
  compactSessionHistory,
  fetchProviderModels,
  sendProviderChat,
  sendProviderChatDetailed,
  sendProviderChatWithFailover,
} from '../src/core/providers.js';

test('CORS capability matrix flags DeepSeek and HTTPS Ollama cleanly', () => {
  assert.equal(checkBrowserCorsSupport('groq', null, 'https:').supported, true);
  assert.equal(checkBrowserCorsSupport('gemini', null, 'https:').supported, true);
  assert.equal(checkBrowserCorsSupport('anthropic', null, 'https:').supported, true);
  assert.equal(checkBrowserCorsSupport('deepseek', null, 'https:').supported, false);
  assert.equal(
    checkBrowserCorsSupport('ollama', 'http://localhost:11434/v1', 'https:').supported,
    false
  );
  assert.equal(
    checkBrowserCorsSupport('ollama', 'http://localhost:11434/v1', 'http:').supported,
    true
  );
});

test('Gemini sends key via x-goog-api-key header instead of URL query and attaches inline image', async () => {
  let capturedUrl = '';
  let capturedOpts = null;

  const mockFetch = async (url, opts) => {
    capturedUrl = url;
    capturedOpts = opts;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Halo dari Gemini' }] } }],
      }),
    };
  };

  const reply = await sendProviderChat({
    providerId: 'gemini',
    model: 'gemini-3.5-flash-lite',
    config: {
      default_provider: 'gemini',
      providers: {
        gemini: { api_key: 'AIza-secret-header', model: 'gemini-3.5-flash-lite', base_url: null },
      },
      custom_providers: {},
    },
    messages: [{ role: 'user', content: 'Analisis gambar ini' }],
    attachments: [
      { kind: 'image', name: 'shot.png', mimeType: 'image/png', base64: 'iVBORw0KGgo=' },
    ],
    mode: 'study',
    fetchImpl: mockFetch,
  });

  assert.equal(reply, 'Halo dari Gemini');
  assert.ok(!capturedUrl.includes('AIza-secret-header'), 'API key must not appear in URL query');
  assert.equal(capturedOpts.headers['x-goog-api-key'], 'AIza-secret-header');
  const body = JSON.parse(capturedOpts.body);
  assert.equal(body.contents[0].parts[1].inlineData.mimeType, 'image/png');
});

test('Anthropic includes direct browser header and OpenAI-compatible custom endpoint formats image_url', async () => {
  const calls = [];
  const mockFetch = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    if (url.includes('anthropic.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ content: [{ text: 'Jawaban Claude' }] }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'Jawaban HF' } }] }),
    };
  };

  const cfg = {
    providers: {
      anthropic: { api_key: 'sk-ant-test', model: 'claude-3-5-sonnet-20241022', base_url: null },
    },
    custom_providers: {
      huggingface: {
        name: 'huggingface',
        base_url: 'https://router.huggingface.co/v1',
        api_key: 'hf_test',
        model: 'Qwen/Qwen2.5-VL',
      },
    },
  };

  const ant = await sendProviderChat({
    providerId: 'anthropic',
    model: 'claude-3-5-sonnet-20241022',
    config: cfg,
    messages: [{ role: 'user', content: 'Tes Claude' }],
    attachments: [],
    mode: 'plan',
    fetchImpl: mockFetch,
  });
  assert.equal(ant, 'Jawaban Claude');
  assert.equal(calls[0].opts.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(calls[0].opts.headers['x-api-key'], 'sk-ant-test');

  const hf = await sendProviderChat({
    providerId: 'huggingface',
    model: 'Qwen/Qwen2.5-VL',
    config: cfg,
    messages: [{ role: 'user', content: 'Cek UI' }],
    attachments: [
      { kind: 'image', name: 'ui.jpg', mimeType: 'image/jpeg', base64: '/9j/4AAQ' },
    ],
    mode: 'build',
    fetchImpl: mockFetch,
  });
  assert.equal(hf, 'Jawaban HF');
  assert.equal(calls[1].url, 'https://router.huggingface.co/v1/chat/completions');
  assert.equal(calls[1].opts.headers.Authorization, 'Bearer hf_test');
  assert.equal(calls[1].body.messages[1].content[1].type, 'image_url');
});

test('filters error/leading-assistant turns and surfaces non-JSON HTTP & Safari CORS errors cleanly', async () => {
  let capturedBody = null;
  const cfg = {
    providers: {
      anthropic: { api_key: 'sk-ant-test', model: 'claude-3-5-sonnet-20241022', base_url: null },
    },
    custom_providers: {},
  };

  await sendProviderChat({
    providerId: 'anthropic',
    model: 'claude-3-5-sonnet-20241022',
    config: cfg,
    messages: [
      { role: 'assistant', content: 'Sapaan awal' },
      { role: 'user', content: 'Halo' },
      { role: 'assistant', isError: true, content: 'Galat sebelumnya' },
      { role: 'user', content: 'Lanjut' },
    ],
    attachments: [],
    mode: 'build',
    fetchImpl: async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ content: [{ text: 'OK' }] }),
      };
    },
  });

  assert.equal(capturedBody.messages[0].role, 'user');
  assert.equal(
    capturedBody.messages.some((m) => String(m.content).includes('Galat sebelumnya')),
    false
  );

  await assert.rejects(
    () =>
      sendProviderChat({
        providerId: 'anthropic',
        model: 'claude-3-5-sonnet-20241022',
        config: cfg,
        messages: [{ role: 'user', content: 'Tes 502' }],
        attachments: [],
        mode: 'build',
        fetchImpl: async () => ({
          ok: false,
          status: 502,
          text: async () => '<html><body>502 Bad Gateway</body></html>',
        }),
      }),
    /HTTP 502/
  );

  await assert.rejects(
    () =>
      sendProviderChat({
        providerId: 'anthropic',
        model: 'claude-3-5-sonnet-20241022',
        config: cfg,
        messages: [{ role: 'user', content: 'Tes Safari' }],
        attachments: [],
        mode: 'build',
        fetchImpl: async () => {
          throw new TypeError('Load failed');
        },
      }),
    /CORS|jaringan/i
  );
});

test('streams SSE chunks with <think> separation, docx attachment, and language directive', async () => {
  const enc = new TextEncoder();
  const sseChunks = [
    'data: {"choices":[{"delta":{"content":"<thi"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"nk>Analisis rahasia</thi"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"nk>Hasil akhir OK"}}]}\n\n',
    'data: [DONE]\n\n',
  ];
  let capturedBody = null;
  const partialEvents = [];

  const stream = new ReadableStream({
    start(controller) {
      for (const c of sseChunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });

  const result = await sendProviderChatDetailed({
    providerId: 'groq',
    model: 'qwen-test',
    config: {
      providers: { groq: { api_key: 'gsk-sse', model: 'qwen-test', base_url: null } },
      custom_providers: {},
    },
    messages: [{ role: 'user', content: 'Ringkas dokumen' }],
    attachments: [{ kind: 'docx', name: 'doc.docx', text: 'Isi kontrak penting' }],
    mode: 'study',
    language: 'en',
    onDelta: (snap) => partialEvents.push(snap),
    fetchImpl: async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'text/event-stream' }),
        body: stream,
      };
    },
  });

  assert.equal(capturedBody.stream, true);
  assert.ok(capturedBody.messages[0].content.includes('Reply in English'));
  assert.ok(capturedBody.messages[1].content.includes('Isi kontrak penting'));
  assert.equal(result.thinking, 'Analisis rahasia');
  assert.equal(result.content, 'Hasil akhir OK');
  assert.ok(partialEvents.length >= 1);
});

test('fails over automatically to next browser-compatible provider on 429 and skips CORS-blocked ones', async () => {
  const attemptedUrls = [];
  const cfg = {
    default_provider: 'groq',
    providers: {
      groq: { api_key: 'gsk-1', model: 'llama-3.3-70b-versatile', base_url: null },
      deepseek: { api_key: 'dsk-1', model: 'deepseek-chat', base_url: null },
      openrouter: { api_key: 'sk-or-1', model: 'meta-llama/llama-3.3-70b-instruct:free', base_url: null },
    },
    custom_providers: {},
  };

  const out = await sendProviderChatWithFailover({
    providerId: 'groq',
    model: 'llama-3.3-70b-versatile',
    config: cfg,
    messages: [{ role: 'user', content: 'Halo' }],
    fetchImpl: async (url) => {
      attemptedUrls.push(url);
      if (url.includes('groq.com')) {
        return { ok: false, status: 429, text: async () => '{"error":{"message":"Rate limit"}}' };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ choices: [{ message: { content: 'Sukses dari OpenRouter' } }] }),
      };
    },
  });

  assert.equal(out.providerId, 'openrouter');
  assert.equal(out.failedOverFrom, 'groq');
  assert.equal(out.content, 'Sukses dari OpenRouter');
  assert.equal(attemptedUrls.some((u) => u.includes('deepseek')), false);
});

test('fetches live /models and compacts older session turns', async () => {
  const cfg = {
    providers: {
      groq: { api_key: 'gsk-1', model: 'llama-3.3-70b-versatile', base_url: null },
    },
    custom_providers: {},
  };

  const modelsRes = await fetchProviderModels({
    providerId: 'groq',
    config: cfg,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: [{ id: 'z-model' }, { id: 'a-model' }] }),
    }),
  });
  assert.deepEqual(modelsRes.models, ['a-model', 'z-model']);

  const history = Array.from({ length: 7 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `Pesan ke-${i + 1}`,
  }));
  const compacted = await compactSessionHistory({
    providerId: 'groq',
    model: 'llama-3.3-70b-versatile',
    config: cfg,
    messages: history,
    language: 'id',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: '- Ringkasan poin 1-3' } }] }),
    }),
  });

  assert.equal(compacted.compactedCount, 3);
  assert.equal(compacted.usedAi, true);
  assert.equal(compacted.messages.length, 5);
  assert.ok(compacted.messages[0].content.includes('Ringkasan poin 1-3'));

  const shortCompacted = await compactSessionHistory({
    providerId: 'groq',
    model: 'llama-3.3-70b-versatile',
    config: cfg,
    messages: [
      { role: 'user', content: 'Pesan singkat 1' },
      { role: 'assistant', content: 'Balasan singkat 1' },
    ],
    language: 'id',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: '- Ringkas 2 pesan' } }] }),
    }),
  });
  assert.equal(shortCompacted.compactedCount, 2);
  assert.equal(shortCompacted.messages.length, 1);
  assert.ok(shortCompacted.messages[0].content.includes('Ringkas 2 pesan'));
});

test('captures API token usage and attaches video/audio inlineData on Gemini', async () => {
  let capturedBody = null;
  const res = await sendProviderChatDetailed({
    providerId: 'gemini',
    model: 'gemini-3.5-flash-lite',
    config: {
      providers: {
        gemini: { api_key: 'AIza-test', model: 'gemini-3.5-flash-lite', base_url: null },
      },
      custom_providers: {},
    },
    messages: [{ role: 'user', content: 'Transkrip video dan audio ini' }],
    attachments: [
      { kind: 'audio', name: 'memo.mp3', mimeType: 'audio/mpeg', size: 1200, base64: 'SUQzAw==' },
      { kind: 'video', name: 'demo.mp4', mimeType: 'video/mp4', size: 4200, base64: 'AAAAFA==' },
    ],
    fetchImpl: async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Analisis selesai' }] } }],
            usageMetadata: {
              promptTokenCount: 145,
              candidatesTokenCount: 32,
              totalTokenCount: 177,
            },
          }),
      };
    },
  });

  assert.equal(res.usage.promptTokens, 145);
  assert.equal(res.usage.completionTokens, 32);
  assert.equal(res.usage.totalTokens, 177);
  assert.equal(res.usage.estimated, false);
  assert.equal(capturedBody.contents[0].parts[1].inlineData.mimeType, 'audio/mpeg');
  assert.equal(capturedBody.contents[0].parts[2].inlineData.mimeType, 'video/mp4');
});
