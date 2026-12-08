# Changelog Lontar Web

Catatan perubahan resmi untuk klien web Lontar (`CRootAgent/lontar`).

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
