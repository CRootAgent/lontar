# Changelog Lontar Web

Catatan perubahan resmi untuk klien web Lontar (`CRootAgent/lontar`).

## v4.2

### Sinkronisasi Ekosistem
- Sinkronisasi versi ekosistem Lontar ke `v4.2` dan pembaruan cache Service Worker (`lontar-web-v4.2`) sejalan dengan perbaikan bebas error `403` pada pengecekan pembaruan CLI dan Android.

## v4.1

### Peningkatan & Perbaikan
- **Tombol `Buat QR & Salin` Eksplisit + Kompresi `lontar1z.`:** Di tab Sinkronisasi, QR Code kini dibuat dari payload terkompresi raw-deflate (`lontar1z.`) tanpa daftar cache `/models` sehingga selalu tampil besar, kontras tinggi di bagian atas hasil ekspor, tidak tersembunyi diam-diam saat daftar model banyak, dan langsung bisa dipindai kamera Android.
- **Dukungan Dekripsi `lontar1z.` & Cache PWA Baru:** Lontar Web kini mendukung impor paket `lontar1.` maupun `lontar1z.` dari CLI dan memperbarui versi cache Service Worker (`lontar-web-v4.1`).

## v4.0

### Fitur Baru (Wave 3: Ekosistem & Power User)
- **QR Code Sinkronisasi `lontar1.`:** Saat mengekspor paket kunci di Pengaturan → Sinkronisasi, Lontar Web langsung menampilkan QR Code kontras tinggi yang dapat dipindai dari kamera Lontar Android.
- **Dikte Suara (Mic) & Baca Suara (TTS):** Tombol mikrofon Web Speech API di kotak input untuk mendikte prompt dalam 12 bahasa, serta tombol `Baca`/`Henti` pada setiap balasan asisten.
- **System Prompt Kustom & Temperature:** Atur instruksi sistem tambahan dan slider `temperature` (`0.0` sampai `2.0`) langsung dari tab `Bahasa & Agen` untuk Gemini, Anthropic, dan seluruh provider OpenAI-compatible.
- **Cadangan/Pulihkan Sesi JSON & Hapus Sesi Tanpa Hapus Kunci:** Unduh cadangan seluruh riwayat sesi ke `.json`, pulihkan/gabungkan kembali kapan saja, atau bersihkan semua sesi tanpa menyentuh API key tersimpan.
- **Dukungan PWA Offline:** Menambahkan `manifest.webmanifest` dan Service Worker (`sw.js`) agar Lontar Web dapat dipasang sebagai aplikasi desktop/tablet dan memuat app shell secara offline.

## v3.3

### Perbaikan Bug & Tata Letak
- Menghapus endpoint kustom kini ikut membersihkan seluruh model terkait di `synced_models`, `recent_models`, dan `hidden_models` (sekaligus membersihkan sisa model yatim saat memuat konfigurasi lama) sehingga model endpoint yang sudah dihapus tidak lagi muncul di daftar pilihan.
- Menghapus pemilih bahasa dan tombol `Impor lontar1.` dari footer sidebar agar lebih ringkas; keduanya tetap tersedia di modal Pengaturan (`Bahasa & Agen` dan `Sinkronisasi lontar1.`).
- Mengunci dimensi modal Pengaturan dan Legal (`height` tetap + `scrollbar-gutter: stable`) agar ukuran dialog tidak melompat saat berpindah antar tab.
- Menambahkan tombol `Tampilkan semua (+N)` / `Ringkas daftar` pada chip `/models` di Pengaturan agar daftar model panjang tidak terpotong diam-diam di 12 item pertama.

### Fitur Baru (Wave 2: Kualitas Baca & Pencarian Model)
- Pemilih model dengan kotak pencarian langsung (`ModelPicker`) menggantikan `<select>` bawaan, mendukung pencarian nama model/provider dan navigasi papan ketik.
- Syntax highlighting kode multi-bahasa (tema gelap dan terang WCAG AA) plus tombol `Unduh` cuplikan dengan ekstensi otomatis di tiap blok kode.
- Perenderan rumus matematika KaTeX (`$...$` inline & `$$...$$` display) serta diagram Mermaid (` ```mermaid `) dengan toggle `Diagram`/`Kode` dan `Unduh SVG`.
- Tombol `Salin tabel` (format TSV siap tempel ke spreadsheet/dokumen) di setiap tabel Markdown.

## v3.2

### Perbaikan Stabilitas & Pengalaman Pakai
- Smart auto-scroll saat streaming jawaban panjang: gulir otomatis berhenti jika pengguna menggulir ke atas, lengkap dengan tombol cepat kembali ke pesan terbaru (`#btn-scroll-bottom`).
- Isolasi status streaming per sesi (`busySessionId`) agar mengganti sesi saat respons berjalan tidak mengunci komposer sesi lain, dilengkapi indikator titik aktif di sidebar.
- Perbaikan alur onboarding untuk pengguna Ollama lokal saja dan akses langsung ke modal Privasi/Lisensi dari layar awal.
- Tinggi kotak input otomatis kembali normal setelah pesan terkirim, plus fallback toast lokal saat CDN sedang tidak dapat dijangkau.
- Perbaikan aksesibilitas sidebar tertutup (`inert`), filter model tersembunyi (`hidden_models`), tombol `Esc` untuk menghentikan streaming, timeout 25 detik saat memuat daftar model, dan dukungan RTL pakai properti logis CSS.
- Pembersihan dependensi tidak terpakai (`animejs` dan `@react-spring/web`) sehingga bundle motion lebih ringan.

### Fitur Baru (Wave 1)
- Edit pesan pengguna, regenerate jawaban asisten, dan hapus satu pesan langsung dari kartu obrolan.
- Draft teks otomatis tersimpan per sesi di `localStorage`.
- Tampilan durasi respons dan perkiraan kecepatan `tok/s` pada balasan asisten.
- Dukungan seret-dan-lepas (drag-and-drop) berkas `.lontar` langsung ke layar onboarding, modal sinkronisasi, maupun area obrolan.
