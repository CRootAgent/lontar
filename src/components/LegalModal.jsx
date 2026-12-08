import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

const TABS = [
  { id: 'privacy', label: 'Kebijakan Privasi' },
  { id: 'terms', label: 'Ketentuan Layanan' },
  { id: 'data', label: 'Audit SDK & Hapus Data' },
];

export default function LegalModal({
  open,
  initialTab = 'privacy',
  onClose,
  onWipeAllData,
}) {
  const [tab, setTab] = useState(initialTab);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setConfirmWipe(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          id="modal-legal"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-legal-title"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="modal-content modal-content-config"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 10, scale: 0.985 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          >
        <div className="modal-header">
          <h2 id="modal-legal-title">Privasi, Ketentuan &amp; Penghapusan Data</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Tutup
          </button>
        </div>

        <div className="modal-tabs" role="tablist" aria-label="Dokumen legal web">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              className={`modal-tab ${tab === entry.id ? 'active-legal-tab' : ''}`}
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <div className="modal-body legal-prose">
          {tab === 'privacy' && (
            <>
              <h3>Kebijakan Privasi Lontar Web</h3>
              <p>
                Lontar Web berjalan 100% di peramban Anda (<em>direct-browser</em>). Kami tidak mengoperasikan server backend akun, tidak melacak analitik, dan tidak memakai cookie pelacak atau periklanan.
              </p>
              <ul>
                <li>
                  <strong>Penyimpanan Lokal:</strong> API key, daftar model, preferensi bahasa, serta sesi chat disimpan hanya di <code>localStorage</code> browser perangkat ini.
                </li>
                <li>
                  <strong>Pengiriman Langsung ke Provider AI:</strong> Saat Anda mengirim pesan, browser langsung menghubungi endpoint penyedia pilihan Anda (Groq, Gemini, OpenRouter, Anthropic, OpenAI, dsb.). Data tunduk pada kebijakan privasi penyedia AI tersebut.
                </li>
                <li>
                  <strong>Ekspor Terenkripsi:</strong> Fitur paket <code>lontar1.</code> mengenkripsi kunci secara lokal via WebCrypto (PBKDF2-HMAC-SHA256 + AES-256-GCM) dengan PIN Anda sebelum disalin atau diunduh.
                </li>
              </ul>
            </>
          )}

          {tab === 'terms' && (
            <>
              <h3>Ketentuan Layanan &amp; Identitas Proyek</h3>
              <ul>
                <li>
                  <strong>Lisensi Gratis Open-Source:</strong> Dilisensikan di bawah GNU GPL-3.0, tanpa biaya langganan, biaya tersembunyi, maupun iklan.
                </li>
                <li>
                  <strong>Tanggung Jawab Kunci API (BYOK):</strong> Kuota, biaya tagihan, dan batas usia kelayakan akun penyedia API eksternal mengikuti syarat &amp; ketentuan masing-masing penyedia AI yang Anda hubungkan.
                </li>
                <li>
                  <strong>Pengembang:</strong> Ahmad Zakky Nurfauzan (NPM 714250028) &amp; Izat Ibrahimovic Irawan (NPM 714250024), Proyek 2 D4 Teknik Informatika ULBI Bandung 2026 (v4.0) · Pelaporan isu:{' '}
                  <a
                    href="https://github.com/CRootAgent/crootagent/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    github.com/CRootAgent/crootagent/issues
                  </a>.
                </li>
              </ul>
            </>
          )}

          {tab === 'data' && (
            <>
              <h3>Audit SDK Eksternal &amp; Kontrol Data Lokal</h3>
              <ul>
                <li>
                  <strong>Font &amp; UI:</strong> Font (Space Grotesk, Instrument Sans, JetBrains Mono) dimuat lokal dari aset situs (self-hosted), tanpa panggilan ke server Google Fonts.
                </li>
                <li>
                  <strong>Dokumen .docx:</strong> Diekstrak lokal di browser memakai <code>DecompressionStream</code> standar tanpa mengirim file mentah ke server luar.
                </li>
                <li>
                  <strong>Modul CDN Opsional:</strong> Notifikasi CrootJS dan pembacaan PDF (<code>pdfjs-dist</code> saat Anda memilih file `.pdf`) dimuat dari <code>cdn.jsdelivr.net</code>.
                </li>
              </ul>

              <div className="sync-card" style={{ marginTop: '0.5rem' }}>
                <h3>Hapus Semua Data Browser</h3>
                <p className="field-help">
                  Menghapus permanen seluruh API key, endpoint kustom, pengaturan, serta seluruh riwayat sesi obrolan dari browser ini.
                </p>
                {!confirmWipe ? (
                  <button
                    type="button"
                    id="btn-request-wipe-all"
                    className="btn btn-danger-outline"
                    onClick={() => setConfirmWipe(true)}
                  >
                    Hapus Kunci &amp; Semua Sesi Chat
                  </button>
                ) : (
                  <div className="form-actions-inline">
                    <button
                      type="button"
                      id="btn-confirm-wipe-all"
                      className="btn btn-primary"
                      onClick={() => {
                        onWipeAllData();
                        setConfirmWipe(false);
                        onClose();
                      }}
                    >
                      Ya, Bersihkan Total Sekarang
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setConfirmWipe(false)}
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
