import React, { useState } from "react";
import { ShieldCheck, Plus, Trash2, CheckCircle2, XCircle, HelpCircle } from "lucide-react";
import { claimService, noteService } from "../../services/filingLensService";
import styles from "./ClaimCheckerView.module.css";

function getVerdictClass(verdict) {
  if (verdict === "matches filing") return styles.verdictMatch;
  if (verdict === "does not match") return styles.verdictMismatch;
  return styles.verdictUnknown;
}

export default function ClaimCheckerView({ documents, onNoteCreated }) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [sourceDocId, setSourceDocId] = useState("");
  const [refDocIds, setRefDocIds] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [editableClaims, setEditableClaims] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function toggleRef(id) {
    setRefDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleStart() {
    if (!sourceDocId) return;
    setError("");
    setLoading(true);
    try {
      const res = await claimService.startClaimAnalysis({
        document_id: sourceDocId,
        reference_document_ids: refDocIds,
      });
      setAnalysis(res);
      setEditableClaims(res.extracted_claims || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResume(action) {
    if (!analysis) return;
    setError("");
    setLoading(true);
    try {
      const res = await claimService.resumeClaimAnalysis(analysis.id, {
        action,
        claims: editableClaims,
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

  return (
    <div className={styles.page}>
      <div>
        <h2 className={styles.title}>LangGraph Claim Checker</h2>
        <p className={styles.subtitle}>
          Extract management claims from a press release or presentation, review/edit at the checkpoint, and verify against reported filings.
        </p>
      </div>

      <div className={styles.card}>
        <div className={styles.setupGrid}>
          <div>
            <label className={styles.fieldLabel}>Source Press Release / Presentation</label>
            <select
              value={sourceDocId}
              onChange={(e) => setSourceDocId(e.target.value)}
              className={styles.select}
            >
              <option value="">Select a ready document...</option>
              {readyDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={styles.fieldLabel}>Reference Filings to Verify Against</label>
            <div className={styles.pills}>
              {readyDocs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => toggleRef(d.id)}
                  className={`${styles.pill} ${refDocIds.includes(d.id) ? styles.pillActive : ""}`}
                >
                  {d.filename}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleStart}
          disabled={!sourceDocId || loading}
          className={styles.primaryBtn}
        >
          <ShieldCheck className={styles.iconSm} />
          {loading ? "Running..." : "Extract Claims"}
        </button>

        {error && <p className={styles.errorText}>{error}</p>}
      </div>

      {analysis?.status === "awaiting_review" && (
        <div className={styles.checkpointCard}>
          <div className={styles.headerBetween}>
            <div>
              <h3 className={styles.sectionTitle}>Checkpoint: Review & Edit Extracted Claims</h3>
              <p className={styles.helperText}>
                Edit any metric, period, basis, or stated value before running verification.
              </p>
            </div>
            <button type="button" onClick={addClaimRow} className={styles.secondaryBtn}>
              <Plus className={styles.iconXs} /> Add Claim
            </button>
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
              Approve & Verify Claims
            </button>
            <button
              type="button"
              onClick={() => handleResume("cancel")}
              disabled={loading}
              className={styles.secondaryBtn}
            >
              Cancel Analysis
            </button>
          </div>
        </div>
      )}

      {analysis?.status === "completed" && (
        <div className={styles.card}>
          <div className={styles.headerBetween}>
            <h3 className={styles.sectionTitle}>Verification Results</h3>
            <button
              type="button"
              onClick={handleGenerateNote}
              disabled={loading}
              className={styles.primaryBtn}
            >
              Draft Analyst Note
            </button>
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
