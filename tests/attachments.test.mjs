import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  TOKEN_CONFIRM_THRESHOLD_CHARS,
  estimateTokensFromChars,
  processSelectedFile,
  shouldConfirmLargeAttachments,
} from '../src/core/attachments.js';

function buildMinimalZip(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const centralDir = [];
  let offset = 0;

  for (const [name, content, compressed = true] of files) {
    const nameBytes = encoder.encode(name);
    const rawBytes = typeof content === 'string' ? encoder.encode(content) : content;
    const payload = compressed ? new Uint8Array(deflateRawSync(rawBytes)) : rawBytes;
    const method = compressed ? 8 : 0;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, rawBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    chunks.push(lfh, payload);
    centralDir.push(cd);
    offset += lfh.length + payload.length;
  }

  const cdSize = centralDir.reduce((acc, b) => acc + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...chunks, ...centralDir, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

test('estimates tokens consistently and triggers confirmation over 16000 chars', () => {
  assert.equal(TOKEN_CONFIRM_THRESHOLD_CHARS, 16000);
  assert.equal(estimateTokensFromChars(400), 100);
  assert.equal(estimateTokensFromChars(16001), 4001);

  assert.equal(
    shouldConfirmLargeAttachments([{ kind: 'text', text: 'a'.repeat(5000) }], 'cek'),
    false
  );
  assert.equal(
    shouldConfirmLargeAttachments([{ kind: 'text', text: 'a'.repeat(16001) }], 'cek'),
    true
  );
});

test('processes source/text files and rejects unsupported binary files cleanly', async () => {
  const txtFile = new File(['fn main() { println!("hi"); }\n'], 'main.rs', {
    type: 'text/plain',
  });
  const parsedTxt = await processSelectedFile(txtFile);
  assert.equal(parsedTxt.kind, 'text');
  assert.equal(parsedTxt.name, 'main.rs');
  assert.ok(parsedTxt.text.includes('println!'));

  const imgFile = new File([new Uint8Array([137, 80, 78, 71])], 'screen.png', {
    type: 'image/png',
  });
  const parsedImg = await processSelectedFile(imgFile);
  assert.equal(parsedImg.kind, 'image');
  assert.equal(parsedImg.mimeType, 'image/png');
  assert.ok(parsedImg.base64.length > 0);

  const exeFile = new File([new Uint8Array([0x7f, 0x45, 0x4c, 0x46])], 'app.bin', {
    type: 'application/octet-stream',
  });
  await assert.rejects(() => processSelectedFile(exeFile), /Format berkas/i);

  const svgFile = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'logo.svg', {
    type: 'image/svg+xml',
  });
  const parsedSvg = await processSelectedFile(svgFile);
  assert.equal(parsedSvg.kind, 'text');
  assert.ok(parsedSvg.text.includes('<svg'));

  const audioFile = new File([new Uint8Array([0x49, 0x44, 0x33, 0x03])], 'suara.mp3', {
    type: 'audio/mpeg',
  });
  const parsedAudio = await processSelectedFile(audioFile);
  assert.equal(parsedAudio.kind, 'audio');
  assert.equal(parsedAudio.mimeType, 'audio/mpeg');
  assert.equal(parsedAudio.audioFormat, 'mp3');
  assert.ok(parsedAudio.base64.length > 0);

  const videoFile = new File([new Uint8Array([0x00, 0x00, 0x00, 0x18])], 'klip.mp4', {
    type: 'video/mp4',
  });
  const parsedVideo = await processSelectedFile(videoFile);
  assert.equal(parsedVideo.kind, 'video');
  assert.equal(parsedVideo.mimeType, 'video/mp4');
  assert.ok(parsedVideo.base64.length > 0);
});

test('extracts text cleanly from compressed .docx ZIP archives and rejects malformed docx', async () => {
  const zipBytes = buildMinimalZip([
    [
      'word/header1.xml',
      '<w:hdr><w:p><w:r><w:t>Spesifikasi Lontar</w:t></w:r></w:p></w:hdr>',
      true,
    ],
    [
      'word/document.xml',
      '<w:document><w:body><w:p><w:r><w:t>Bab 1 &amp; Ringkasan</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>CLI</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Rust</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>',
      true,
    ],
  ]);

  const docxFile = new File([zipBytes], 'rencana.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const parsedDocx = await processSelectedFile(docxFile);
  assert.equal(parsedDocx.kind, 'docx');
  assert.equal(parsedDocx.name, 'rencana.docx');
  assert.ok(parsedDocx.text.includes('Spesifikasi Lontar'));
  assert.ok(parsedDocx.text.includes('Bab 1 & Ringkasan'));
  assert.ok(parsedDocx.text.includes('CLI'));
  assert.ok(parsedDocx.text.includes('Rust'));

  const badDocx = new File([new Uint8Array([1, 2, 3, 4])], 'rusak.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  await assert.rejects(() => processSelectedFile(badDocx), /ZIP|tidak valid/i);
});
