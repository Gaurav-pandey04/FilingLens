import React, { useEffect, useState } from "react";
import { UploadCloud, Trash2, RefreshCw, AlertCircle, CheckCircle2, Clock, Loader2, RotateCcw, AlertTriangle } from "lucide-react";
import { documentService } from "../../services/filingLensService";
import FactsInspector from "../../components/FactsInspector/FactsInspector";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";
import styles from "./DocumentsView.module.css";

const PIPELINE_STAGES = [
  {
    key: "queued",
    label: "1. Queued",
    detail: "File validated and queued for background ingestion.",
  },
  {
    key: "parsing",
    label: "2. Parsing",
    detail: "Extracting layout, tables, and financial facts (large PDFs may take a few minutes).",
  },
  {
    key: "chunking",
    label: "3. Chunking & PII Scrub",
    detail: "Masking PII and splitting into semantic sections and atomic tables.",
  },
  {
    key: "embedding",
    label: "4. Embedding",
    detail: "Generating NVIDIA NIM vector embeddings and indexing for hybrid search.",
  },
];

const STAGE_INDEX = {
  queued: 0,
  parsing: 1,
  chunking: 2,
  embedding: 3,
};

function getStageDetail(status) {
  const found = PIPELINE_STAGES.find((s) => s.key === status);
  return found ? found.detail : "";
}

function getStatusClass(status) {
  if (status === "ready") return styles.statusReady;
  if (status === "failed") return styles.statusFailed;
  if (["parsing", "chunking", "embedding"].includes(status)) return styles.statusPending;
  return styles.statusQueued;
}

export default function DocumentsView({ documents, onRefresh, loadError = "" }) {
  const [dragging, setDragging] = useState(false);
  const [isPublicFiling, setIsPublicFiling] = useState(true);
  const [company, setCompany] = useState("");
  const [fiscalYear, setFiscalYear] = useState("");
  const [basis, setBasis] = useState("consolidated");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [selectedFacts, setSelectedFacts] = useState(null);
  const [loadingFacts, setLoadingFacts] = useState(false);
  const [selectedSkipped, setSelectedSkipped] = useState(null);

  useEffect(() => {
    const hasPending = documents.some((d) =>
      ["queued", "parsing", "chunking", "embedding"].includes(d.status)
    );
    if (!hasPending) return undefined;
    const timer = setInterval(onRefresh, 2500);
    return () => clearInterval(timer);
  }, [documents, onRefresh]);

  async function handleFiles(files) {
    if (!files || files.length === 0) return;
    setError("");
    setUploading(true);
    try {
      for (const file of files) {
        await documentService.uploadDocument(file, {
          isPublicFiling,
          company,
          fiscalYear,
          basis,
        });
      }
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  const [docToDelete, setDocToDelete] = useState(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  async function confirmDeleteDoc() {
    if (!docToDelete) return;
    setError("");
    setDeletingDoc(true);
    try {
      await documentService.deleteUpload(docToDelete.id);
      if (selectedFacts?.docId === docToDelete.id) setSelectedFacts(null);
      setDocToDelete(null);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingDoc(false);
    }
  }

  async function handleRetry(id) {
    setError("");
    try {
      await documentService.retryDocument(id);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function inspectFacts(doc) {
    setError("");
    setLoadingFacts(true);
    setSelectedFacts({ docId: doc.id, filename: doc.filename, facts: [] });
    try {
      const facts = await documentService.getDocumentFacts(doc.id);
      setSelectedFacts({ docId: doc.id, filename: doc.filename, facts });
    } catch (err) {
      setSelectedFacts(null);
      setError(err.message);
    } finally {
      setLoadingFacts(false);
    }
  }

  const activeDocs = documents.filter((d) =>
    ["queued", "parsing", "chunking", "embedding"].includes(d.status)
  );

  return (
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div>
          <h2 className={styles.title}>Document Library</h2>
          <p className={styles.subtitle}>
            Upload annual reports, quarterly results, press releases, presentations, or XBRL filings.
          </p>
        </div>
        <button type="button" onClick={onRefresh} className={styles.secondaryBtn}>
          <RefreshCw className={styles.iconSm} />
          Refresh
        </button>
      </div>

      <div className={styles.card}>
        <div className={styles.metaGrid}>
          <input
            type="text"
            placeholder="Company (optional)"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className={styles.input}
          />
          <input
            type="text"
            placeholder="Fiscal Year (e.g. FY25)"
            value={fiscalYear}
            onChange={(e) => setFiscalYear(e.target.value)}
            className={styles.input}
          />
          <select
            value={basis}
            onChange={(e) => setBasis(e.target.value)}
            className={styles.select}
          >
            <option value="consolidated">Consolidated</option>
            <option value="standalone">Standalone</option>
          </select>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={isPublicFiling}
              onChange={(e) => setIsPublicFiling(e.target.checked)}
              className={styles.checkbox}
            />
            <span>Public Filing (keep directors)</span>
          </label>
        </div>

        <div
          data-tour="documents-upload"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ""}`}
        >
          <UploadCloud className={styles.dropIcon} />
          <p className={styles.dropTitle}>
            {uploading ? "Uploading and queuing..." : "Drag & drop PDF or XBRL files here"}
          </p>
          <p className={styles.dropHint}>
            PII is automatically scrubbed before any LLM or embedding call.
          </p>
          <label className={styles.browseLabel}>
            Browse Files
            <input
              type="file"
              accept=".pdf,.xml,.xbrl,.xhtml"
              multiple
              className={styles.hiddenInput}
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>
        </div>

        {(error || loadError) && (
          <div className={styles.errorBox}>
            <AlertCircle className={styles.iconSm} />
            <span>{error || loadError}</span>
          </div>
        )}
      </div>

      {activeDocs.map((doc) => {
        const currentIdx = STAGE_INDEX[doc.status] ?? 0;
        const pct = Math.max(0, Math.min(100, doc.progress_pct ?? 0));
        return (
          <div key={`progress-${doc.id}`} className={styles.progressCard}>
            <div className={styles.progressHeader}>
              <div className={styles.progressTitleWrap}>
                <Loader2 className={styles.spinner} />
                <h3 className={styles.progressTitle}>Processing: {doc.filename}</h3>
              </div>
              <span className={styles.progressPct}>{pct}% · Auto-refreshing</span>
            </div>

            <div className={styles.progressBarTrack}>
              <div className={styles.progressBarFill} style={{ width: `${pct}%` }} />
            </div>

            <div className={styles.stepper}>
              {PIPELINE_STAGES.map((stage, idx) => {
                const isDone = idx < currentIdx;
                const isActive = idx === currentIdx;
                const stepClass = isDone
                  ? styles.stepDone
                  : isActive
                  ? styles.stepActive
                  : "";
                return (
                  <div key={stage.key} className={`${styles.stepItem} ${stepClass}`}>
                    {isDone ? (
                      <CheckCircle2 className={styles.iconXs} />
                    ) : isActive ? (
                      <Loader2 className={styles.spinner} />
                    ) : (
                      <Clock className={styles.iconXs} />
                    )}
                    <span>{stage.label}</span>
                  </div>
                );
              })}
            </div>

            <p className={styles.progressHint}>
              {doc.progress_message || getStageDetail(doc.status)}
            </p>
          </div>
        );
      })}

      <div className={styles.tableCard} data-tour="documents-table">
        <table className={styles.table}>
          <thead className={styles.thead}>
            <tr>
              <th className={styles.th}>Document</th>
              <th className={styles.th}>Metadata</th>
              <th className={styles.th}>Status</th>
              <th className={`${styles.th} ${styles.actionsCell}`}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {documents.length === 0 ? (
              <tr>
                <td colSpan={4} className={styles.emptyCell}>
                  No documents uploaded yet.
                </td>
              </tr>
            ) : (
              documents.map((doc) => (
                <tr key={doc.id} className={styles.tr}>
                  <td className={styles.td}>
                    <div className={styles.docName}>{doc.filename}</div>
                    <div className={styles.docMeta}>
                      {doc.file_type.toUpperCase()} · {(doc.file_size_bytes / 1024).toFixed(1)} KB
                      {doc.page_count ? ` · ${doc.page_count} pages` : ""}
                    </div>
                    {(doc.progress_message || STAGE_INDEX[doc.status] !== undefined) && (
                      <div className={styles.stageMessage}>
                        {doc.progress_message || getStageDetail(doc.status)}
                      </div>
                    )}
                    {doc.error_message && <div className={styles.docError}>{doc.error_message}</div>}
                  </td>
                  <td className={`${styles.td} ${styles.docMeta}`}>
                    <div>
                      {doc.company || "—"} {doc.fiscal_year ? `(${doc.fiscal_year})` : ""}
                    </div>
                    <div className={styles.capitalize}>
                      {doc.basis} · {doc.unit}
                    </div>
                  </td>
                  <td className={styles.td}>
                    <span className={`${styles.statusBadge} ${getStatusClass(doc.status)}`}>
                      {doc.status === "ready" ? (
                        <CheckCircle2 className={styles.iconXs} />
                      ) : doc.status === "failed" ? (
                        <AlertCircle className={styles.iconXs} />
                      ) : (
                        <Clock className={styles.iconXs} />
                      )}
                      {doc.status}
                    </span>
                    {doc.skipped_chunks?.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSkipped({
                              filename: doc.filename,
                              chunks: doc.skipped_chunks,
                            })
                          }
                          className={styles.skippedBtn}
                        >
                          <AlertTriangle className={styles.iconXs} />
                          {doc.skipped_chunks.length} skipped
                        </button>
                      </div>
                    )}
                  </td>
                  <td className={`${styles.td} ${styles.actionsCell}`}>
                    {doc.status === "failed" && (
                      <button
                        type="button"
                        onClick={() => handleRetry(doc.id)}
                        className={styles.retryBtn}
                      >
                        <RotateCcw className={styles.iconXs} />
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => inspectFacts(doc)}
                      className={styles.factsBtn}
                    >
                      Facts
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocToDelete(doc)}
                      aria-label={`Delete ${doc.filename}`}
                      className={styles.deleteBtn}
                    >
                      <Trash2 className={styles.iconSm} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedSkipped && (
        <div className={styles.skippedCard}>
          <div className={styles.headerRow}>
            <div>
              <h3 className={styles.factsTitle}>
                Skipped Chunks (Safety Screening) — {selectedSkipped.filename}
              </h3>
              <p className={styles.subtitle}>
                These chunks were excluded from vector embeddings by the endpoint safety filter, but remain searchable via full-text search.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSkipped(null)}
              className={styles.factsBtn}
            >
              Close
            </button>
          </div>
          {selectedSkipped.chunks.map((sc, idx) => (
            <div key={idx} className={styles.skippedItem}>
              <div className={styles.skippedMeta}>
                {sc.chunk_code} · {sc.section}
                {sc.page != null ? ` · Page ${sc.page}` : ""} — {sc.reason}
              </div>
              <div className={styles.skippedPreview}>{sc.preview}</div>
            </div>
          ))}
        </div>
      )}

      {selectedFacts && (
        <FactsInspector
          filename={selectedFacts.filename}
          facts={selectedFacts.facts}
          loading={loadingFacts}
          onClose={() => setSelectedFacts(null)}
        />
      )}

      <ConfirmModal
        open={Boolean(docToDelete)}
        title="Delete Document"
        message="Deleting this document permanently removes its uploaded file, chunks, embeddings, financial facts, and audit traces from this workspace."
        targetName={docToDelete?.filename || ""}
        confirmLabel="Delete Document"
        busy={deletingDoc}
        onCancel={() => setDocToDelete(null)}
        onConfirm={confirmDeleteDoc}
      />
    </div>
  );
}
