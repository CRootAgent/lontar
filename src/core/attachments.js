export const TOKEN_CONFIRM_THRESHOLD_CHARS = 16000;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_BYTES = 12 * 1024 * 1024;
export const MAX_DOCX_BYTES = 12 * 1024 * 1024;
export const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 16 * 1024 * 1024;

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'toml', 'yaml', 'yml', 'csv', 'tsv', 'log',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'rs', 'py', 'kt', 'kts', 'java',
  'go', 'c', 'cpp', 'h', 'hpp', 'css', 'scss', 'html', 'xml', 'svg', 'sql', 'sh', 'bash',
]);

const IMAGE_MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

const AUDIO_MIME_BY_EXT = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  flac: 'audio/flac',
};

const VIDEO_MIME_BY_EXT = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  '3gp': 'video/3gpp',
};

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function formatAttachmentSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function estimateTokensFromChars(charCount) {
  const n = Number(charCount) || 0;
  if (n <= 0) return 0;
  return Math.ceil(n / 4);
}

export function computeAttachmentStats(attachments = [], promptText = '') {
  let chars = String(promptText || '').length;
  let imageCount = 0;
  let audioCount = 0;
  let videoCount = 0;
  for (const att of attachments) {
    if (att.kind === 'image') {
      imageCount += 1;
      chars += 1024;
    } else if (att.kind === 'audio') {
      audioCount += 1;
      chars += 2048;
    } else if (att.kind === 'video') {
      videoCount += 1;
      chars += 4096;
    } else if (att.text) {
      chars += att.text.length;
    }
  }
  return {
    chars,
    estimatedTokens: estimateTokensFromChars(chars),
    imageCount,
    audioCount,
    videoCount,
  };
}

export function shouldConfirmLargeAttachments(attachments = [], promptText = '') {
  if (!attachments.length) return false;
  const stats = computeAttachmentStats(attachments, promptText);
  return stats.chars > TOKEN_CONFIRM_THRESHOLD_CHARS;
}

async function inflateRawDeflate(compressedBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser tidak mendukung DecompressionStream untuk membaca arsip .docx.');
  }
  const inputStream = new ReadableStream({
    start(controller) {
      controller.enqueue(compressedBytes);
      controller.close();
    },
  });
  const decompressedStream = inputStream.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = decompressedStream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES) {
      throw new Error('Isi berkas .docx terlalu besar atau rusak.');
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function findZipEndOfCentralDirectory(bytes) {
  const minOffset = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

function readZipCentralDirectory(bytes) {
  const eocdOffset = findZipEndOfCentralDirectory(bytes);
  if (eocdOffset < 0) {
    throw new Error('Berkas .docx bukan arsip ZIP yang valid.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > bytes.length) {
    throw new Error('Direktori arsip .docx rusak atau terpotong.');
  }

  const decoder = new TextDecoder('utf-8');
  const entries = [];
  let cursor = cdOffset;
  const cdEnd = cdOffset + cdSize;

  while (cursor + 46 <= cdEnd) {
    const sig = view.getUint32(cursor, true);
    if (sig !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const fileName = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
    entries.push({
      fileName,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    cursor = nameStart + nameLen + extraLen + commentLen;
  }

  return entries;
}

async function readZipEntryBytes(bytes, entry) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const off = entry.localHeaderOffset;
  if (off + 30 > bytes.length || view.getUint32(off, true) !== 0x04034b50) {
    throw new Error(`Header entri '${entry.fileName}' di .docx tidak valid.`);
  }
  if (entry.uncompressedSize > MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES) {
    throw new Error(`Entri '${entry.fileName}' di .docx melebihi batas ukuran.`);
  }
  const localNameLen = view.getUint16(off + 26, true);
  const localExtraLen = view.getUint16(off + 28, true);
  const dataStart = off + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) {
    throw new Error(`Data entri '${entry.fileName}' terpotong.`);
  }
  const slice = bytes.subarray(dataStart, dataEnd);
  if (entry.method === 0) return slice;
  if (entry.method === 8) return inflateRawDeflate(slice);
  throw new Error(`Metode kompresi ZIP (${entry.method}) pada .docx tidak didukung.`);
}

function decodeXmlEntities(raw) {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function extractTextFromWordXml(xml) {
  const structured = String(xml || '')
    .replace(/<w:tab\b[^>]*\/?>/gi, '\t')
    .replace(/<w:(?:br|cr)\b[^>]*\/?>/gi, '\n')
    .replace(/<\/w:tc>/gi, '\t')
    .replace(/<\/w:tr>/gi, '\n')
    .replace(/<\/w:p>/gi, '\n');

  const stripped = structured.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(stripped)
    .replace(/\t+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractDocxTextFromBuffer(arrayBuffer) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  const entries = readZipCentralDirectory(bytes);
  const entryMap = new Map(entries.map((e) => [e.fileName, e]));

  const decoder = new TextDecoder('utf-8');
  const sections = [];

  const headerEntries = entries
    .filter((e) => /^word\/header\d+\.xml$/i.test(e.fileName))
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
  for (const h of headerEntries) {
    const raw = decoder.decode(await readZipEntryBytes(bytes, h));
    const text = extractTextFromWordXml(raw);
    if (text) sections.push(text);
  }

  const mainDoc = entryMap.get('word/document.xml');
  if (!mainDoc) {
    throw new Error('Berkas .docx tidak mengandung word/document.xml.');
  }
  const mainXml = decoder.decode(await readZipEntryBytes(bytes, mainDoc));
  const mainText = extractTextFromWordXml(mainXml);
  if (mainText) sections.push(mainText);

  const footnotes = entryMap.get('word/footnotes.xml');
  if (footnotes) {
    const fnXml = decoder.decode(await readZipEntryBytes(bytes, footnotes));
    const fnText = extractTextFromWordXml(fnXml);
    if (fnText) sections.push(`[Catatan Kaki]\n${fnText}`);
  }

  const footerEntries = entries
    .filter((e) => /^word\/footer\d+\.xml$/i.test(e.fileName))
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
  for (const f of footerEntries) {
    const raw = decoder.decode(await readZipEntryBytes(bytes, f));
    const text = extractTextFromWordXml(raw);
    if (text) sections.push(text);
  }

  return sections.join('\n\n').trim();
}

async function extractPdfTextFromBuffer(arrayBuffer) {
  const pdfjs = await import(
    /* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs'
  );
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc =
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  }
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p += 1) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lines = content.items.map((item) => item.str || '').join(' ').trim();
    if (lines) pages.push(`--- Halaman ${p} ---\n${lines}`);
  }
  return pages.join('\n\n');
}

export async function processSelectedFile(file, options = {}) {
  if (!file) throw new Error('Berkas tidak valid.');
  const name = String(file.name || 'berkas');
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const mime = String(file.type || '').toLowerCase();

  if (TEXT_EXTENSIONS.has(ext) || mime.startsWith('text/') || mime === 'image/svg+xml') {
    if (file.size > MAX_TEXT_BYTES) {
      throw new Error(`Ukuran berkas teks '${name}' melebihi batas 2 MB.`);
    }
    const text = await file.text();
    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'text',
      name,
      size: file.size,
      text,
    };
  }

  if (IMAGE_MIME_BY_EXT[ext] || mime.startsWith('image/')) {
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error(`Ukuran gambar '${name}' melebihi batas 5 MB.`);
    }
    const resolvedMime = IMAGE_MIME_BY_EXT[ext] || mime;
    const buf = new Uint8Array(await file.arrayBuffer());
    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'image',
      name,
      mimeType: resolvedMime,
      size: file.size,
      base64: bytesToBase64(buf),
    };
  }

  if (AUDIO_MIME_BY_EXT[ext] || mime.startsWith('audio/')) {
    if (file.size > MAX_AUDIO_BYTES) {
      throw new Error(`Ukuran audio '${name}' melebihi batas 12 MB.`);
    }
    const resolvedMime = mime.startsWith('audio/') ? mime : AUDIO_MIME_BY_EXT[ext] || 'audio/mpeg';
    const buf = new Uint8Array(await file.arrayBuffer());
    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'audio',
      name,
      mimeType: resolvedMime,
      audioFormat: ext === 'wav' ? 'wav' : 'mp3',
      size: file.size,
      base64: bytesToBase64(buf),
    };
  }

  if (VIDEO_MIME_BY_EXT[ext] || mime.startsWith('video/')) {
    if (file.size > MAX_VIDEO_BYTES) {
      throw new Error(`Ukuran video '${name}' melebihi batas 20 MB.`);
    }
    const resolvedMime = mime.startsWith('video/') ? mime : VIDEO_MIME_BY_EXT[ext] || 'video/mp4';
    const buf = new Uint8Array(await file.arrayBuffer());
    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'video',
      name,
      mimeType: resolvedMime,
      size: file.size,
      base64: bytesToBase64(buf),
    };
  }

  if (ext === 'docx' || mime === DOCX_MIME) {
    if (file.size > MAX_DOCX_BYTES) {
      throw new Error(`Ukuran DOCX '${name}' melebihi batas 12 MB.`);
    }
    const docxExtractor = options.docxExtractor || extractDocxTextFromBuffer;
    const buf = await file.arrayBuffer();
    const text = await docxExtractor(buf);
    if (!text || !text.trim()) {
      throw new Error(`Dokumen '${name}' tidak berisi teks yang dapat diekstrak.`);
    }
    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'docx',
      name,
      size: file.size,
      text: text.trim(),
    };
  }

  if (ext === 'pdf' || mime === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(`Ukuran PDF '${name}' melebihi batas 12 MB.`);
    }
    const pdfExtractor = options.pdfExtractor || extractPdfTextFromBuffer;
    const buf = await file.arrayBuffer();
    const text = await pdfExtractor(buf);
    if (!text || !text.trim()) {
      throw new Error(
        `PDF '${name}' tidak berisi teks yang bisa diekstrak (kemungkinan hasil scan gambar).`
      );
    }
    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'pdf',
      name,
      size: file.size,
      text: text.trim(),
    };
  }

  throw new Error(
    `Format berkas '${name}' belum didukung di Web. Gunakan teks/kode, DOCX, PDF, gambar, audio, atau video.`
  );
}
