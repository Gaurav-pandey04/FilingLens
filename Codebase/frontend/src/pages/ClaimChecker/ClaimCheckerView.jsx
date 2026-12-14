import React, { useState } from "react";
import {
  ShieldCheck,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  HelpCircle,
  UploadCloud,
  Check,
  FileText,
  FolderOpen,
  Search,
  X,
} from "lucide-react";
import { claimService, documentService, noteService } from "../../services/filingLensService";
import styles from "./ClaimCheckerView.module.css";

function getVerdictClass(verdict) {
  if (verdict === "matches filing") return styles.verdictMatch;
  if (verdict === "does not match") return styles.verdictMismatch;
  return styles.verdictUnknown;
}

export default function ClaimCheckerView({ documents, onNoteCreated }) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [sourceMode, setSourceMode] = useState("paste"); // paste | upload | existing
  const [pastedText, setPastedText] = useState("");
  const [uploadFile, setUploadFile] = useState(null);
  const [sourceDocId, setSourceDocId] = useState("");
  const [sourceSearch, setSourceSearch] = useState("");
  const [refDocIds, setRefDocIds] = useState([]);
  const [refSearch, setRefSearch] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [editableClaims, setEditableClaims] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");

  function toggleRef(id) {
    setRefDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function waitForDocumentReady(docId) {
    for (let i = 0; i < 60; i += 1) {
      const all = await documentService.listDocuments();
      const found = all.find((d) => d.id === docId);
      if (!found) throw new Error("Uploaded document not found.");
      setStatusMessage(
        found.progress_message || `Processing press release (${found.status})...`
      );
      if (found.status === "ready") return found;
      if (found.status === "failed") {
        throw new Error(found.error_message || "Document processing failed.");
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error("Timed out waiting for press release processing.");
  }

  async function handleStart() {
    setError("");
    setStatusMessage("");
    setLoading(true);
    try {
      let payload = { reference_document_ids: refDocIds };
      if (sourceMode === "paste") {
        if (!pastedText.trim()) {
          throw new Error("Paste your press release or presentation text first.");
        }
        payload.claim_text = pastedText.trim();
      } else if (sourceMode === "upload") {
        if (!uploadFile) {
          throw new Error("Choose a press release or presentation file to upload.");
        }
        setStatusMessage("Uploading press release...");
        const uploaded = await documentService.uploadDocument(uploadFile, {
          isPublicFiling: true,
        });
        await waitForDocumentReady(uploaded.id);
        payload.document_id = uploaded.id;
      } else {
        if (!sourceDocId) {
          throw new Error("Select a source document first.");
        }
        payload.document_id = sourceDocId;
      }

      setStatusMessage("Extracting quantitative claims...");
      const res = await claimService.startClaimAnalysis(payload);
      setAnalysis(res);
      setEditableClaims(
        (res.extracted_claims || []).map((c, idx) => ({
          claim_id: String(c.claim_id || `clm_${idx + 1}`),
          metric: String(c.metric || ""),
          period: String(c.period || ""),
          basis: String(c.basis || "consolidated"),
          stated_value: c.stated_value != null ? String(c.stated_value) : "",
          unit: String(c.unit || "INR crore"),
          source_quote: c.source_quote || null,
        }))
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setStatusMessage("");
    }
  }

  async function handleResume(action) {
    if (!analysis) return;
    setError("");
    setLoading(true);
    try {
      const normalizedClaims = editableClaims.map((c, idx) => ({
        claim_id: String(c.claim_id || `clm_${idx + 1}`),
        metric: String(c.metric || ""),
        period: String(c.period || ""),
        basis: String(c.basis || "consolidated"),
        stated_value: c.stated_value != null ? String(c.stated_value) : "",
        unit: String(c.unit || "INR crore"),
        source_quote: c.source_quote || null,
      }));
      const res = await claimService.resumeClaimAnalysis(analysis.id, {
        action,
        claims: normalizedClaims,
      });
      setAnalysis(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateNote() {
    if (!analysis) return;
    setError("");
    setLoading(true);
    try {
      const note = await noteService.createNote({ claim_analysis_id: analysis.id });
      onNoteCreated(note);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function updateClaim(idx, field, val) {
    setEditableClaims((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, [field]: val } : c))
    );
  }

  function addClaimRow() {
    setEditableClaims((prev) => [
      ...prev,
      {
        claim_id: `clm_${prev.length + 1}`,
        metric: "",
        period: "",
        basis: "consolidated",
        stated_value: "",
        unit: "INR crore",
      },
    ]);
  }

  const filteredSourceDocs = readyDocs.filter((d) =>
    !sourceSearch.trim()
      ? true
      : (d.filename || "").toLowerCase().includes(sourceSearch.trim().toLowerCase())
  );
  const filteredRefDocs = readyDocs.filter((d) =>
    !refSearch.trim()
      ? true
      : (d.filename || "").toLowerCase().includes(refSearch.trim().toLowerCase())
  );

  const currentStep =
    analysis?.status === "completed"
      ? 3
      : analysis?.status === "awaiting_review"
      ? 2
      : 1;

  const canStart =
    !loading &&
    ((sourceMode === "paste" && pastedText.trim().length > 0) ||
      (sourceMode === "upload" && Boolean(uploadFile)) ||
      (sourceMode === "existing" && Boolean(sourceDocId)));

  const handleReset = () => {
    setAnalysis(null);
    setEditableClaims([]);
    setError("");
    setStatusMessage("");
  };

  return (
    <div className={styles.page}>
      <div>
        <h2 className={styles.title}>Verify Management Claims</h2>
        <p className={styles.subtitle}>
          Paste or upload a press release/presentation, review extracted claims, and verify them against your reported filings.
        </p>
      </div>

      <div className={styles.stepper} data-tour="claims-stepper">
        <div
          className={`${styles.stepItem} ${
            currentStep === 1 ? styles.stepActive : styles.stepDone
          }`}
        >
          1. Source & Reference Filings
        </div>
        <div
          className={`${styles.stepItem} ${
            currentStep === 2
              ? styles.stepActive
              : currentStep > 2
              ? styles.stepDone
              : ""
          }`}
        >
          2. Review & Edit Claims
        </div>
        <div
          className={`${styles.stepItem} ${
            currentStep === 3 ? styles.stepActive : ""
          }`}
        >
          3. Verification Report
        </div>
      </div>

      {currentStep === 1 && (
        <div className={styles.card}>
          <div className={styles.setupGrid}>
            <div className={styles.subPanel}>
              <div className={styles.panelHeader}>
                <div className={styles.panelTitleGroup}>
                  <span className={styles.panelBadge}>1</span>
                  <div>
                    <h3 className={styles.panelTitle}>Press Release / Presentation Source</h3>
                    <p className={styles.panelSubtitle}>
                      Choose where to extract management claims from.
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.segmentedControl}>
                <button
                  type="button"
                  onClick={() => setSourceMode("paste")}
                  className={`${styles.segmentTab} ${
                    sourceMode === "paste" ? styles.segmentTabActive : ""
                  }`}
                >
                  <FileText className={styles.iconXs} />
                  Paste Text
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode("upload")}
                  className={`${styles.segmentTab} ${
                    sourceMode === "upload" ? styles.segmentTabActive : ""
                  }`}
                >
                  <UploadCloud className={styles.iconXs} />
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode("existing")}
                  className={`${styles.segmentTab} ${
                    sourceMode === "existing" ? styles.segmentTabActive : ""
                  }`}
                >
                  <FolderOpen className={styles.iconXs} />
                  Existing Filing
                </button>
              </div>

              {sourceMode === "paste" && (
                <div className={styles.textareaWrap}>
                  <textarea
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Paste press release highlights or investor presentation claims here (e.g., Consolidated revenue grew 11% to INR 5,24,105 crore in FY26...)"
                    className={styles.textarea}
                  />
                  <div className={styles.textareaFooter}>
                    <span>Supports multi-line highlights, tables, or bullet points</span>
                    <span>{pastedText.trim().length} chars</span>
                  </div>
                </div>
              )}

              {sourceMode === "upload" && (
                <div className={styles.uploadBox}>
                  <div className={styles.uploadIconWrap}>
                    <UploadCloud className={styles.iconSm} />
                  </div>
                  {uploadFile ? (
                    <div className={styles.selectedFileChip}>
                      <FileText className={styles.iconXs} />
                      <span>
                        {uploadFile.name} ({(uploadFile.size / 1024).toFixed(1)} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() => setUploadFile(null)}
                        className={styles.chipClearBtn}
                        aria-label="Remove file"
                      >
                        <X className={styles.iconXs} />
                      </button>
                    </div>
                  ) : (
                    <div className={styles.helperText}>
                      Upload a press release PDF or XBRL directly — it will process and extract claims automatically.
                    </div>
                  )}
                  <label className={styles.uploadBtn}>
                    {uploadFile ? "Change File" : "Choose PDF / XBRL"}
                    <input
                      type="file"
                      accept=".pdf,.xml,.xbrl,.xhtml"
                      className={styles.hiddenInput}
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              )}

              {sourceMode === "existing" && (
                <>
                  <div className={styles.searchWrap}>
                    <Search className={styles.searchIcon} />
                    <input
                      type="text"
                      value={sourceSearch}
                      onChange={(e) => setSourceSearch(e.target.value)}
                      placeholder="Search uploaded documents..."
                      className={styles.searchInput}
                    />
                  </div>
                  <div className={styles.docList}>
                    {filteredSourceDocs.length === 0 ? (
                      <span className={styles.helperText}>No matching ready documents.</span>
                    ) : (
                      filteredSourceDocs.map((d) => {
                        const selected = sourceDocId === d.id;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setSourceDocId(d.id)}
                            className={`${styles.docItem} ${
                              selected ? styles.docItemSelected : ""
                            }`}
                          >
                            <div className={styles.docItemMain}>
                              <span
                                className={`${styles.docCheckBox} ${
                                  selected ? styles.docCheckBoxSelected : ""
                                }`}
                              >
                                {selected && <Check className={styles.iconXs} />}
                              </span>
                              <span className={styles.docName}>{d.filename}</span>
                            </div>
                            <span className={styles.docMetaPill}>
                              {d.file_type || "DOC"}
                              {d.page_count ? ` · ${d.page_count}p` : ""}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>

            <div className={styles.subPanel}>
              <div className={styles.panelHeader}>
                <div className={styles.panelTitleGroup}>
                  <span className={styles.panelBadge}>2</span>
                  <div>
                    <h3 className={styles.panelTitle}>Reference Filings to Verify Against</h3>
                    <p className={styles.panelSubtitle}>
                      {refDocIds.length === 0
                        ? `Using all ${readyDocs.length} ready filings by default.`
                        : `Verifying against ${refDocIds.length} selected filing(s).`}
                    </p>
                  </div>
                </div>
                {refDocIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setRefDocIds([])}
                    className={styles.clearLink}
                  >
                    Use All ({readyDocs.length})
                  </button>
                ) : (
                  <span className={styles.countPill}>All ({readyDocs.length})</span>
                )}
              </div>

              <div className={styles.searchWrap}>
                <Search className={styles.searchIcon} />
                <input
                  type="text"
                  value={refSearch}
                  onChange={(e) => setRefSearch(e.target.value)}
                  placeholder="Filter reference filings..."
                  className={styles.searchInput}
                />
              </div>

              <div className={styles.docList}>
                {filteredRefDocs.length === 0 ? (
                  <span className={styles.helperText}>No ready filings available.</span>
                ) : (
                  filteredRefDocs.map((d) => {
                    const selected = refDocIds.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleRef(d.id)}
                        className={`${styles.docItem} ${
                          selected ? styles.docItemSelected : ""
                        }`}
                      >
                        <div className={styles.docItemMain}>
                          <span
                            className={`${styles.docCheckBox} ${
                              selected ? styles.docCheckBoxSelected : ""
                            }`}
                          >
                            {selected && <Check className={styles.iconXs} />}
                          </span>
                          <span className={styles.docName}>{d.filename}</span>
                        </div>
                        <span className={styles.docMetaPill}>
                          {d.file_type || "DOC"}
                          {d.page_count ? ` · ${d.page_count}p` : ""}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div className={styles.stepFooterBar}>
            <span className={styles.footerSummary}>
              {refDocIds.length > 0
                ? `${refDocIds.length} reference filing(s) pinned for verification`
                : `All ${readyDocs.length} ready filing(s) will be searched for reported numbers`}
            </span>
            <button
              type="button"
              onClick={handleStart}
              disabled={!canStart}
              className={styles.primaryBtn}
            >
              <ShieldCheck className={styles.iconSm} />
              {loading ? statusMessage || "Extracting..." : "Extract Claims"}
            </button>
          </div>

          {error && <p className={styles.errorText}>{error}</p>}
        </div>
      )}

      {currentStep === 2 && analysis?.status === "awaiting_review" && (
        <div className={styles.checkpointCard}>
          <div className={styles.headerBetween}>
            <div>
              <h3 className={styles.sectionTitle}>Checkpoint: Review & Edit Extracted Claims</h3>
              <p className={styles.helperText}>
                Verify or edit any metric, period, basis, or stated value before checking against reported filings.
              </p>
            </div>
            <button type="button" onClick={addClaimRow} className={styles.secondaryBtn}>
              <Plus className={styles.iconXs} /> Add Claim
            </button>
          </div>

          <div className={styles.claimHeaderRow}>
            <span>Metric</span>
            <span>Period</span>
            <span>Basis</span>
            <span>Stated Value</span>
            <span>Unit</span>
            <span />
          </div>

          <div className={styles.claimsList}>
            {editableClaims.map((c, idx) => (
              <div key={idx} className={styles.claimRow}>
                <input
                  value={c.metric || ""}
                  onChange={(e) => updateClaim(idx, "metric", e.target.value)}
                  placeholder="Metric"
                  className={styles.cellInput}
                />
                <input
                  value={c.period || ""}
                  onChange={(e) => updateClaim(idx, "period", e.target.value)}
                  placeholder="Period"
                  className={styles.cellInput}
                />
                <select
                  value={c.basis || "consolidated"}
                  onChange={(e) => updateClaim(idx, "basis", e.target.value)}
                  className={styles.cellInput}
                >
                  <option value="consolidated">consolidated</option>
                  <option value="standalone">standalone</option>
                </select>
                <input
                  value={c.stated_value || ""}
                  onChange={(e) => updateClaim(idx, "stated_value", e.target.value)}
                  placeholder="Stated Value"
                  className={styles.cellInput}
                />
                <input
                  value={c.unit || ""}
                  onChange={(e) => updateClaim(idx, "unit", e.target.value)}
                  placeholder="Unit"
                  className={styles.cellInput}
                />
                <button
                  type="button"
                  onClick={() =>
                    setEditableClaims((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className={styles.removeBtn}
                  aria-label="Remove claim"
                >
                  <Trash2 className={styles.iconSm} />
                </button>
              </div>
            ))}
          </div>

          <div className={styles.actionsRow}>
            <button
              type="button"
              onClick={() => handleResume("verify")}
              disabled={loading || editableClaims.length === 0}
              className={styles.primaryBtn}
            >
              {loading ? "Verifying..." : "Approve & Verify Claims"}
            </button>
            <button
              type="button"
              onClick={() => handleResume("cancel")}
              disabled={loading}
              className={styles.secondaryBtn}
            >
              Cancel Analysis
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={loading}
              className={styles.secondaryBtn}
            >
              Start Over
            </button>
          </div>
          {error && <p className={styles.errorText}>{error}</p>}
        </div>
      )}

      {currentStep === 3 && analysis?.status === "completed" && (
        <div className={styles.card}>
          <div className={styles.headerBetween}>
            <h3 className={styles.sectionTitle}>Verification Results</h3>
            <div className={styles.actionsRow}>
              <button
                type="button"
                onClick={handleReset}
                disabled={loading}
                className={styles.secondaryBtn}
              >
                Verify Another
              </button>
              <button
                type="button"
                onClick={handleGenerateNote}
                disabled={loading}
                className={styles.primaryBtn}
              >
                Draft Analyst Note
              </button>
            </div>
          </div>

          <div className={styles.claimsList}>
            {analysis.verified_claims.map((vc, idx) => (
              <div key={idx} className={styles.verdictCard}>
                <div className={styles.headerBetween}>
                  <span className={styles.verdictTitle}>
                    {vc.metric} ({vc.period} · {vc.basis}) — Stated: {vc.stated_value} {vc.unit}
                  </span>
                  <span className={`${styles.verdictBadge} ${getVerdictClass(vc.verdict)}`}>
                    {vc.verdict === "matches filing" ? (
                      <CheckCircle2 className={styles.iconXs} />
                    ) : vc.verdict === "does not match" ? (
                      <XCircle className={styles.iconXs} />
                    ) : (
                      <HelpCircle className={styles.iconXs} />
                    )}
                    {vc.verdict}
                  </span>
                </div>
                <p className={styles.helperText}>{vc.explanation}</p>
                {vc.reported_value && (
                  <p className={styles.verdictReported}>
                    Reported Value: <strong>{vc.reported_value}</strong>
                  </p>
                )}
                {(vc.citations?.length > 0 || vc.chunk_ids?.length > 0) && (
                  <div className={styles.verdictCitations}>
                    {(vc.citations?.length > 0
                      ? vc.citations.map((cit, cIdx) => (
                          <span key={cit.chunk_id || cIdx} className={styles.citationTag}>
                            <FileText className={styles.iconXs} />
                            {cit.label || `${cit.filename} · p.${cit.page || 1}`}
                          </span>
                        ))
                      : vc.chunk_ids.map((cid) => (
                          <span key={cid} className={styles.citationTag}>
                            {cid}
                          </span>
                        )))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className={styles.aiNotice}>
            AI-generated claim comparison · Cross-verify verdicts and cited filing chunks against original reports · Not investment advice.
          </div>
        </div>
      )}
    </div>
  );
}
