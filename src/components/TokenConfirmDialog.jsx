export default function TokenConfirmDialog({ message, onCancel, onConfirm }) {
  if (!message) return null;

  return (
    <div
      id="modal-token-confirm"
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-token-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-content modal-sm">
        <div className="modal-header">
          <h2 id="modal-token-title">Konfirmasi Pemakaian Token Lampiran</h2>
        </div>
        <div className="modal-body">
          <p className="field-help" style={{ color: 'var(--color-ink-2)', fontSize: 'var(--text-sm)' }}>
            {message}
          </p>
        </div>
        <div className="modal-footer">
          <button type="button" id="btn-token-cancel" className="btn btn-outline" onClick={onCancel}>
            Batal &amp; Tinjau Lampiran
          </button>
          <button type="button" id="btn-token-confirm" className="btn btn-primary" onClick={onConfirm}>
            Tetap Kirim
          </button>
        </div>
      </div>
    </div>
  );
}
