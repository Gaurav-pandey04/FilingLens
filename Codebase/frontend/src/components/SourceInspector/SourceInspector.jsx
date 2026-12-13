import React from "react";
import { X, AlertTriangle, FileText } from "lucide-react";
import styles from "./SourceInspector.module.css";

export default function SourceInspector({ citationId, citation, onClose }) {
  if (!citation) return null;

  return (
    <aside className={styles.drawer}>
      <div className={styles.header}>
        <div className={styles.headerTitleWrap}>
          <FileText className={styles.headerIcon} />
          <h3 className={styles.headerTitle}>Source Inspector</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close source inspector"
          className={styles.closeBtn}
        >
          <X className={styles.iconSm} />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.tags}>
          <span className={`${styles.tag} ${styles.tagMono}`}>{citationId}</span>
          {citation.section && <span className={styles.tag}>{citation.section}</span>}
          {citation.page != null && (
            <span className={`${styles.tag} ${styles.tagSecondary}`}>
              Page {citation.page}
            </span>
          )}
        </div>

        <div className={styles.metaGrid}>
          <div>
            <span className={styles.metaLabel}>Basis:</span>{" "}
            <span className={styles.metaValue}>{citation.basis}</span>
          </div>
          <div>
            <span className={styles.metaLabel}>Unit:</span>{" "}
            <span className={styles.metaValue}>{citation.unit}</span>
          </div>
        </div>

        {citation.ocr_low_confidence && (
          <div className={styles.ocrWarning}>
            <AlertTriangle className={styles.iconSm} />
            <span>
              Low OCR confidence flagged on this scanned page. Verify numbers against original PDF.
            </span>
          </div>
        )}

        <div>
          <h4 className={styles.quoteHeading}>Quoted Source Chunk</h4>
          <div className={styles.quoteBox}>{citation.text}</div>
        </div>
      </div>
    </aside>
  );
}
