import React, { useState } from "react";
import { ShieldCheck, Plus, Trash2, CheckCircle2, XCircle, HelpCircle } from "lucide-react";
import { api } from "../api/client";

const VERDICT_BADGE = {
  "matches filing": "bg-emerald-50 text-[#059669] border-[#059669]/30",
  "does not match": "bg-red-50 text-[#DC2626] border-[#DC2626]/30",
  "cannot determine": "bg-amber-50 text-[#D97706] border-[#D97706]/30",
};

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
      const res = await api.startClaimAnalysis({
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
      const res = await api.resumeClaimAnalysis(analysis.id, {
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
      const note = await api.createNote({ claim_analysis_id: analysis.id });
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
    <div className="p-6 max-w-6xl mx-auto w-full space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#0F172A]">LangGraph Claim Checker</h2>
        <p className="text-sm text-[#475569]">
          Extract management claims from a press release or presentation, review/edit at the checkpoint, and verify against reported filings.
        </p>
      </div>

      {/* Setup Card */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">
              Source Press Release / Presentation
            </label>
            <select
              value={sourceDocId}
              onChange={(e) => setSourceDocId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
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
            <label className="block text-xs font-medium text-[#475569] mb-1">
              Reference Filings to Verify Against
            </label>
            <div className="flex flex-wrap gap-2">
              {readyDocs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => toggleRef(d.id)}
                  className={`px-2.5 py-1 rounded-full text-xs border ${
                    refDocIds.includes(d.id)
                      ? "bg-[#0F766E] text-white border-[#0F766E]"
                      : "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]"
                  }`}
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
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium disabled:opacity-50"
        >
          <ShieldCheck className="w-4 h-4" />
          {loading ? "Running..." : "Extract Claims"}
        </button>

        {error && <p className="text-sm text-[#DC2626]">{error}</p>}
      </div>

      {/* Checkpoint Review */}
      {analysis?.status === "awaiting_review" && (
        <div className="bg-[#FFFFFF] border border-[#0F766E]/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">
                Checkpoint: Review & Edit Extracted Claims
              </h3>
              <p className="text-xs text-[#475569]">
                Edit any metric, period, basis, or stated value before running verification.
              </p>
            </div>
            <button
              type="button"
              onClick={addClaimRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-medium hover:bg-[#F1F5F9]"
            >
              <Plus className="w-3.5 h-3.5" /> Add Claim
            </button>
          </div>

          <div className="space-y-2">
            {editableClaims.map((c, idx) => (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-6 gap-2 items-center bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                <input
                  value={c.metric || ""}
                  onChange={(e) => updateClaim(idx, "metric", e.target.value)}
                  placeholder="Metric"
                  className="px-2.5 py-1.5 rounded border border-[#E2E8F0] bg-white text-xs"
                />
                <input
                  value={c.period || ""}
                  onChange={(e) => updateClaim(idx, "period", e.target.value)}
                  placeholder="Period"
                  className="px-2.5 py-1.5 rounded border border-[#E2E8F0] bg-white text-xs"
                />
                <select
                  value={c.basis || "consolidated"}
                  onChange={(e) => updateClaim(idx, "basis", e.target.value)}
                  className="px-2.5 py-1.5 rounded border border-[#E2E8F0] bg-white text-xs"
                >
                  <option value="consolidated">consolidated</option>
                  <option value="standalone">standalone</option>
                </select>
                <input
                  value={c.stated_value || ""}
                  onChange={(e) => updateClaim(idx, "stated_value", e.target.value)}
                  placeholder="Stated Value"
                  className="px-2.5 py-1.5 rounded border border-[#E2E8F0] bg-white text-xs"
                />
                <input
                  value={c.unit || ""}
                  onChange={(e) => updateClaim(idx, "unit", e.target.value)}
                  placeholder="Unit"
                  className="px-2.5 py-1.5 rounded border border-[#E2E8F0] bg-white text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setEditableClaims((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded justify-self-end"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleResume("verify")}
              disabled={loading || editableClaims.length === 0}
              className="px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium disabled:opacity-50"
            >
              Approve & Verify Claims
            </button>
            <button
              type="button"
              onClick={() => handleResume("cancel")}
              disabled={loading}
              className="px-4 py-2 rounded-lg border border-[#E2E8F0] text-sm text-[#475569] hover:bg-[#F1F5F9]"
            >
              Cancel Analysis
            </button>
          </div>
        </div>
      )}

      {/* Completed Verdicts */}
      {analysis?.status === "completed" && (
        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#0F172A]">Verification Results</h3>
            <button
              type="button"
              onClick={handleGenerateNote}
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium"
            >
              Draft Analyst Note
            </button>
          </div>

          <div className="space-y-3">
            {analysis.verified_claims.map((vc, idx) => (
              <div key={idx} className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-sm text-[#0F172A]">
                    {vc.metric} ({vc.period} · {vc.basis}) — Stated: {vc.stated_value} {vc.unit}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                      VERDICT_BADGE[vc.verdict] || VERDICT_BADGE["cannot determine"]
                    }`}
                  >
                    {vc.verdict === "matches filing" ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : vc.verdict === "does not match" ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : (
                      <HelpCircle className="w-3.5 h-3.5" />
                    )}
                    {vc.verdict}
                  </span>
                </div>
                <p className="text-xs text-[#475569]">{vc.explanation}</p>
                {vc.reported_value && (
                  <p className="text-xs text-[#0F172A]">
                    Reported Value: <span className="font-medium">{vc.reported_value}</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
