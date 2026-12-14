import React, { useEffect } from "react";
import { X, AlertTriangle, FileText } from "lucide-react";
import MarkdownContent from "../MarkdownContent/MarkdownContent";
import styles from "./SourceInspector.module.css";

export default function SourceInspector({ citationId, citation, onClose }) {
  useEffect(() => {
    if (!citation) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [citation, onClose]);

  if (!citation) return null;

  return (
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Source Inspector"
    >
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
            {citation.document_name && (
              <span className={styles.tag}>{citation.document_name}</span>
            )}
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
            <div className={styles.quoteBox}>
              <MarkdownContent text={citation.text} />
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
