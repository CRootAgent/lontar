# Lontar Web

Antarmuka web resmi untuk ekosistem **Lontar v4.0** (installable PWA) yang dibangun memakai **React 19 + Vite**, modul **CrootJS v0.0.28**, **KaTeX**, **Mermaid**, dan **QR Sync** serta palet Neutral Carbon Ash & Coral Sand (mode gelap/terang) yang selaras dengan Lontar CLI.

## Fitur Utama

- **Sinkronisasi `lontar1.` Ber-PIN:** Impor dan ekspor seluruh API key, model, Recent Models, serta endpoint kustom dengan enkripsi WebCrypto (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`) agar terbaca oleh Lontar CLI maupun Lontar Android.
- **Direct-Browser Multi-Provider & Streaming SSE:** Mendukung Groq, Google Gemini (`x-goog-api-key` header), OpenRouter, Hugging Face Router, OpenAI, Anthropic, serta endpoint OpenAI-compatible kustom secara langsung dari browser dengan streaming SSE real-time, filter lipat `<think>`, tombol Hentikan (`AbortController`), muat model live (`/models`), dan auto-failover otomatis antar penyedia CORS-ready. Provider yang memblokir CORS browser (seperti DeepSeek atau Ollama HTTP localhost dari halaman HTTPS) tetap disimpan untuk sinkronisasi ke CLI/Android.
- **Lampiran Berkas & Konfirmasi Token:** Mendukung unggah berkas teks/kode/SVG, pembaca `.docx` murni di browser (`DecompressionStream` tanpa server/CDN), ekstraksi teks PDF di peramban (`pdfjs-dist`), serta gambar dengan dialog konfirmasi apabila total konteks melebihi `16.000` karakter (~`4.000` token).
- **12 Bahasa, Mode Kerja & Ringkas Sesi:** Mendukung 12 bahasa antarmuka + arahan balasan AI, mode `Build`, `Plan`, dan `Study`, pencarian & ubah nama sesi, `/compact` ringkas konteks, perenderan Markdown + tombol salin kode, serta ekspor riwayat sesi ke Markdown.

## Menjalankan & Pengujian Lokal

```bash
npm install
npm run dev
npm run build
npm test
```

Dilisensikan di bawah **GNU General Public License v3.0 (GPL-3.0)**, **Ahmad Zakky Nurfauzan** (NPM: **714250028**) & **Izat Ibrahimovic Irawan** (NPM: **714250024**), D4TI ULBI Bandung.
