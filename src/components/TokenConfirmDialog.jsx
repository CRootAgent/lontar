import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export default function TokenConfirmDialog({ message, onCancel, onConfirm }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {Boolean(message) && (
        <motion.div
          id="modal-token-confirm"
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-token-title"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
        >
          <motion.div
            className="modal-content modal-sm"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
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
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
