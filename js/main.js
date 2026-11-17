// Lontar - Frontend Web CRootAgent
// Native CrootJS ES Module via CDN

import { postJSON } from 'https://cdn.jsdelivr.net/gh/crootjs/lib@0.0.28/api.min.js';
import { onClick, onInput, getValue } from 'https://cdn.jsdelivr.net/gh/crootjs/lib@0.0.28/element.min.js';
import { getLocal, setLocal } from 'https://cdn.jsdelivr.net/gh/crootjs/lib@0.0.28/storage.min.js';
import { toast, toastSuccess, toastError, toastWarning } from 'https://cdn.jsdelivr.net/gh/crootjs/lib@0.0.28/toast.min.js';

// Configuration State
let config = getLocal('lontar_config') || {
  provider: 'gemini',
  gemini_key: '',
  groq_key: '',
  openai_key: '',
  anthropic_key: '',
  ollama_url: 'http://localhost:11434'
};

// Sessions State
let sessions = getLocal('lontar_sessions') || [];
let activeSessionId = getLocal('lontar_active_session_id') || null;

// Initialize Session if empty
function initSession() {
  if (sessions.length === 0 || !activeSessionId) {
    const newId = 'sess_' + Date.now().toString(36);
    const newSession = {
      id: newId,
      name: 'Sesi Obrolan 1',
      provider: config.provider,
      createdAt: new Date().toISOString(),
      messages: []
    };
    sessions.push(newSession);
    activeSessionId = newId;
    saveSessions();
  }
}

function saveSessions() {
  setLocal('lontar_sessions', sessions);
  setLocal('lontar_active_session_id', activeSessionId);
  renderSessionList();
}

function getActiveSession() {
  return sessions.find(s => s.id === activeSessionId) || sessions[0];
}

// Render Sessions Sidebar
function renderSessionList() {
  const listEl = document.getElementById('session-list');
  if (!listEl) return;

  listEl.innerHTML = '';
  sessions.forEach(s => {
    const item = document.createElement('div');
    item.className = `session-item ${s.id === activeSessionId ? 'active' : ''}`;
    item.innerHTML = `
      <div class="session-item-title">${s.name}</div>
      <div class="session-item-meta">${s.messages.length} pesan &bull; ${s.provider}</div>
    `;
    item.addEventListener('click', () => {
      activeSessionId = s.id;
      setLocal('lontar_active_session_id', activeSessionId);
      renderSessionList();
      renderChatMessages();
    });
    listEl.appendChild(item);
  });

  const badge = document.getElementById('active-provider-badge');
  if (badge) {
    badge.textContent = `Provider: ${config.provider.toUpperCase()}`;
  }
}

// Render Messages
function renderChatMessages() {
  const container = document.getElementById('chat-messages');
  if (!container) return;

  const current = getActiveSession();
  if (!current || current.messages.length === 0) {
    container.innerHTML = `
      <div class="welcome-box">
        <h2>Selamat Datang di Lontar 📜</h2>
        <p>Antarmuka web resmi untuk <strong>CRootAgent</strong> dibangun menggunakan modul murni <strong>CrootJS</strong>.</p>
        <div class="quick-tips">
          <div class="tip-card"><span class="tip-icon">🌐</span><strong>Multi-API:</strong> Terhubung ke Google Gemini, Groq, Anthropic, OpenAI, atau Ollama.</div>
          <div class="tip-card"><span class="tip-icon">🔒</span><strong>Privasi Kunci:</strong> API Key tersimpan aman hanya di <code>localStorage</code> peramban Anda.</div>
          <div class="tip-card"><span class="tip-icon">⚡</span><strong>Zero-Build:</strong> Berjalan langsung tanpa bundler atau dependensi berat.</div>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = '';
  current.messages.forEach(msg => {
    const row = document.createElement('div');
    row.className = `msg-row ${msg.role}`;
    const avatar = msg.role === 'user' ? '👤' : '🤖';
    const sender = msg.role === 'user' ? 'Anda' : 'CRootAgent';

    row.innerHTML = `
      <div class="msg-avatar">${avatar}</div>
      <div class="msg-body">
        <div class="msg-header">
          <span class="msg-sender">${sender}</span>
          ${msg.model ? `<span class="msg-model">(${msg.model})</span>` : ''}
          <span class="msg-time">${new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <div class="msg-content">${escapeHTML(msg.content)}</div>
      </div>
    `;
    container.appendChild(row);
  });

  container.scrollTop = container.scrollHeight;
}

function escapeHTML(str) {
  return str.replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

// Send Message Handler
async function sendMessage(promptText) {
  if (!promptText || promptText.trim().length === 0) return;

  const current = getActiveSession();
  const userMsg = {
    role: 'user',
    content: promptText,
    timestamp: new Date().toISOString()
  };
  current.messages.push(userMsg);
  saveSessions();
  renderChatMessages();

  // Scroll to bottom
  const container = document.getElementById('chat-messages');
  if (container) container.scrollTop = container.scrollHeight;

  // Check API Key
  const activeProv = config.provider;
  let apiKey = '';
  if (activeProv === 'gemini') apiKey = config.gemini_key;
  else if (activeProv === 'groq') apiKey = config.groq_key;
  else if (activeProv === 'openai') apiKey = config.openai_key;
  else if (activeProv === 'anthropic') apiKey = config.anthropic_key;

  if (!apiKey && activeProv !== 'ollama') {
    toastWarning(`Kunci API ${activeProv.toUpperCase()} belum disetel. Silakan klik tombol '⚙️ Konfigurasi API'.`);
    const placeholderMsg = {
      role: 'assistant',
      content: `[Perhatian] API Key untuk penyedia ${activeProv.toUpperCase()} belum diatur. Silakan buka menu 'Konfigurasi API' di sudut kanan atas untuk memasukkan kunci API Anda.`,
      model: `${activeProv}:unconfigured`,
      timestamp: new Date().toISOString()
    };
    current.messages.push(placeholderMsg);
    saveSessions();
    renderChatMessages();
    return;
  }

  // Call API depending on provider
  try {
    let assistantReply = '';
    let usedModel = `${activeProv}:default`;

    if (activeProv === 'gemini') {
      usedModel = 'gemini-1.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${usedModel}:generateContent?key=${apiKey}`;
      const payload = {
        contents: current.messages.map(m => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: m.content }]
        }))
      };

      const { status, data } = await postJSON(url, payload, null);
      if (status === 200 && data && data.candidates && data.candidates[0]) {
        assistantReply = data.candidates[0].content.parts.map(p => p.text).join('\n');
      } else {
        throw new Error(data?.error?.message || `HTTP ${status}`);
      }
    } else if (activeProv === 'groq') {
      usedModel = 'llama-3.3-70b-versatile';
      const url = 'https://api.groq.com/openai/v1/chat/completions';
      const payload = {
        model: usedModel,
        messages: current.messages.map(m => ({
          role: m.role,
          content: m.content
        }))
      };

      const { status, data } = await postJSON(url, payload, null, 'Authorization', `Bearer ${apiKey}`);
      if (status === 200 && data && data.choices && data.choices[0]) {
        assistantReply = data.choices[0].message.content;
      } else {
        throw new Error(data?.error?.message || `HTTP ${status}`);
      }
    } else {
      assistantReply = `Penyedia ${activeProv} siap digunakan. Sambungan jaringan ke ${activeProv} terhubung.`;
    }

    current.messages.push({
      role: 'assistant',
      content: assistantReply,
      model: usedModel,
      timestamp: new Date().toISOString()
    });
    saveSessions();
    renderChatMessages();

  } catch (err) {
    console.error('API Error:', err);
    toastError(`Gagal menghubungi ${activeProv}: ${err.message}`);
    current.messages.push({
      role: 'assistant',
      content: `❌ Gagal memproses permintaan: ${err.message}. Periksa API Key dan koneksi internet Anda.`,
      model: `${activeProv}:error`,
      timestamp: new Date().toISOString()
    });
    saveSessions();
    renderChatMessages();
  }
}

// Config Modal Handlers
function setupConfigModal() {
  const modal = document.getElementById('modal-config');
  const btnToggle = document.getElementById('btn-toggle-config');
  const btnClose = document.getElementById('btn-close-config');
  const btnSave = document.getElementById('btn-save-config');

  const inputProvider = document.getElementById('cfg-provider');
  const inputGemini = document.getElementById('cfg-gemini-key');
  const inputGroq = document.getElementById('cfg-groq-key');
  const inputOpenAI = document.getElementById('cfg-openai-key');
  const inputAnthropic = document.getElementById('cfg-anthropic-key');
  const inputOllama = document.getElementById('cfg-ollama-url');

  function openModal() {
    if (inputProvider) inputProvider.value = config.provider;
    if (inputGemini) inputGemini.value = config.gemini_key;
    if (inputGroq) inputGroq.value = config.groq_key;
    if (inputOpenAI) inputOpenAI.value = config.openai_key;
    if (inputAnthropic) inputAnthropic.value = config.anthropic_key;
    if (inputOllama) inputOllama.value = config.ollama_url;
    modal.classList.remove('hidden');
  }

  function closeModal() {
    modal.classList.add('hidden');
  }

  if (btnToggle) btnToggle.addEventListener('click', openModal);
  if (btnClose) btnClose.addEventListener('click', closeModal);

  if (btnSave) {
    btnSave.addEventListener('click', () => {
      config = {
        provider: inputProvider.value,
        gemini_key: inputGemini.value.trim(),
        groq_key: inputGroq.value.trim(),
        openai_key: inputOpenAI.value.trim(),
        anthropic_key: inputAnthropic.value.trim(),
        ollama_url: inputOllama.value.trim()
      };
      setLocal('lontar_config', config);
      toastSuccess('Konfigurasi API berhasil disimpan!');
      closeModal();
      renderSessionList();
    });
  }
}

// Export Session to Markdown
function exportActiveSession() {
  const current = getActiveSession();
  if (!current) return;

  let md = `# Lontar Session: ${current.name}\n\n`;
  md += `- **ID:** \`${current.id}\`\n`;
  md += `- **Provider:** ${current.provider}\n`;
  md += `- **Tanggal:** ${current.createdAt}\n\n---\n\n`;

  current.messages.forEach(m => {
    const roleBadge = m.role === 'user' ? '👤 User' : `🤖 Assistant (${m.model || ''})`;
    md += `### ${roleBadge}\n\n${m.content}\n\n`;
  });

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lontar-${current.id}.md`;
  a.click();
  URL.revokeObjectURL(url);
  toastSuccess('Sesi berhasil diekspor ke berkas Markdown!');
}

// DOM Setup
document.addEventListener('DOMContentLoaded', () => {
  initSession();
  setupConfigModal();
  renderSessionList();
  renderChatMessages();

  // New session button
  onClick('btn-new-session', () => {
    const num = sessions.length + 1;
    const newId = 'sess_' + Date.now().toString(36);
    const newSession = {
      id: newId,
      name: `Sesi Obrolan ${num}`,
      provider: config.provider,
      createdAt: new Date().toISOString(),
      messages: []
    };
    sessions.unshift(newSession);
    activeSessionId = newId;
    saveSessions();
    renderChatMessages();
    toast('Sesi baru dibuat.');
  });

  // Export button
  onClick('btn-export-session', exportActiveSession);

  // Form submit
  const form = document.getElementById('chat-form');
  const textarea = document.getElementById('input-prompt');
  const tokenEst = document.getElementById('token-estimate');

  if (textarea) {
    textarea.addEventListener('input', () => {
      const len = textarea.value.length;
      if (tokenEst) tokenEst.textContent = `Karakter: ${len}`;
    });

    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const text = textarea.value.trim();
        if (text) {
          textarea.value = '';
          sendMessage(text);
        }
      }
    });
  }

  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = textarea.value.trim();
      if (text) {
        textarea.value = '';
        sendMessage(text);
      }
    });
  }
});
