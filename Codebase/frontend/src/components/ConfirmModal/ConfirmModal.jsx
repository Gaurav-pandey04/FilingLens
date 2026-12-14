import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import styles from "./ConfirmModal.module.css";

export default function ConfirmModal({
  open,
  title = "Confirm Delete",
  message = "Are you sure you want to delete this item? This action cannot be undone.",
  targetName = "",
  confirmLabel = "Delete",
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape" && !busy) onCancel?.();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => {
        if (!busy) onCancel?.();
      }}
    >
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.titleRow}>
            <div className={styles.iconBadge}>
              <AlertTriangle className={styles.iconSm} />
            </div>
            <h3 id="confirm-modal-title" className={styles.title}>
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={styles.closeBtn}
            aria-label="Close confirmation dialog"
          >
            <X className={styles.iconSm} />
          </button>
        </div>

        <p className={styles.message}>{message}</p>

        {targetName && <div className={styles.targetChip}>{targetName}</div>}

        <div className={styles.actions}>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={styles.cancelBtn}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={styles.confirmBtn}
          >
            {busy ? "Deleting..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
