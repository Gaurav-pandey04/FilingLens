import React, { useEffect, useState } from "react";
import { UploadCloud, Trash2, RefreshCw, AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { api } from "../api/client";

const STATUS_STYLES = {
  ready: "bg-emerald-50 text-[#059669] border-[#059669]/30",
  failed: "bg-red-50 text-[#DC2626] border-[#DC2626]/30",
  queued: "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]",
  parsing: "bg-amber-50 text-[#D97706] border-[#D97706]/30",
  chunking: "bg-amber-50 text-[#D97706] border-[#D97706]/30",
  embedding: "bg-amber-50 text-[#D97706] border-[#D97706]/30",
};

export default function DocumentsView({ documents, onRefresh }) {
  const [dragging, setDragging] = useState(false);
  const [isPublicFiling, setIsPublicFiling] = useState(true);
  const [company, setCompany] = useState("");
  const [fiscalYear, setFiscalYear] = useState("");
  const [basis, setBasis] = useState("consolidated");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [selectedFacts, setSelectedFacts] = useState(null);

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
        await api.uploadDocument(file, { isPublicFiling, company, fiscalYear, basis });
      }
      await onRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id) {
    setError("");
    try {
      await api.deleteUpload(id);
      if (selectedFacts?.docId === id) setSelectedFacts(null);
      await onRefresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function inspectFacts(doc) {
    try {
      const facts = await api.getDocumentFacts(doc.id);
      setSelectedFacts({ docId: doc.id, filename: doc.filename, facts });
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="p-6 max-w-6xl mx-auto w-full space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-[#0F172A]">Document Library</h2>
          <p className="text-sm text-[#475569]">
            Upload annual reports, quarterly results, press releases, presentations, or XBRL filings.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] text-sm text-[#0F172A] hover:bg-[#F1F5F9]"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Upload Card */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            placeholder="Company (optional)"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A]"
          />
          <input
            type="text"
            placeholder="Fiscal Year (e.g. FY25)"
            value={fiscalYear}
            onChange={(e) => setFiscalYear(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A]"
          />
          <select
            value={basis}
            onChange={(e) => setBasis(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A]"
          >
            <option value="consolidated">Consolidated</option>
            <option value="standalone">Standalone</option>
          </select>
          <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A] cursor-pointer">
            <input
              type="checkbox"
              checked={isPublicFiling}
              onChange={(e) => setIsPublicFiling(e.target.checked)}
              className="accent-[#0F766E]"
            />
            <span>Public Filing (keep directors)</span>
          </label>
        </div>

        <div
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
          className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
            dragging ? "border-[#0F766E] bg-teal-50/40" : "border-[#E2E8F0] bg-[#F8FAFC]"
          }`}
        >
          <UploadCloud className="w-8 h-8 text-[#0F766E] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#0F172A]">
            {uploading ? "Uploading and queuing..." : "Drag & drop PDF or XBRL files here"}
          </p>
          <p className="text-xs text-[#475569] mt-1">
            PII is automatically scrubbed before any LLM or embedding call.
          </p>
          <label className="inline-block mt-4 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium cursor-pointer hover:opacity-95">
            Browse Files
            <input
              type="file"
              accept=".pdf,.xml,.xbrl,.xhtml"
              multiple
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
          </label>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-[#DC2626]/30 text-sm text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Document Table */}
      <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[#475569] text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Document</th>
              <th className="px-4 py-3">Metadata</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {documents.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-[#475569]">
                  No documents uploaded yet.
                </td>
              </tr>
            ) : (
              documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#0F172A]">{doc.filename}</div>
                    <div className="text-xs text-[#475569]">
                      {doc.file_type.toUpperCase()} · {(doc.file_size_bytes / 1024).toFixed(1)} KB
                      {doc.page_count ? ` · ${doc.page_count} pages` : ""}
                    </div>
                    {doc.error_message && (
                      <div className="text-xs text-[#DC2626] mt-1">{doc.error_message}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#475569]">
                    <div>{doc.company || "—"} {doc.fiscal_year ? `(${doc.fiscal_year})` : ""}</div>
                    <div className="capitalize">
                      {doc.basis} · {doc.unit}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                        STATUS_STYLES[doc.status] || STATUS_STYLES.queued
                      }`}
                    >
                      {doc.status === "ready" ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : doc.status === "failed" ? (
                        <AlertCircle className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {doc.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => inspectFacts(doc)}
                      className="px-2.5 py-1 rounded border border-[#E2E8F0] text-xs text-[#0F172A] hover:bg-[#F1F5F9]"
                    >
                      Facts
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc.id)}
                      aria-label={`Delete ${doc.filename}`}
                      className="p-1.5 rounded text-[#DC2626] hover:bg-red-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedFacts && (
        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Extracted Financial Facts — {selectedFacts.filename}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedFacts(null)}
              className="text-xs text-[#475569] hover:text-[#0F172A]"
            >
              Close
            </button>
          </div>
          {selectedFacts.facts.length === 0 ? (
            <p className="text-sm text-[#475569]">No structured financial facts extracted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F1F5F9] text-[#475569]">
                  <tr>
                    <th className="px-3 py-2">Metric</th>
                    <th className="px-3 py-2">Canonical</th>
                    <th className="px-3 py-2">Value</th>
                    <th className="px-3 py-2">Basis / Unit</th>
                    <th className="px-3 py-2">Page</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {selectedFacts.facts.map((f) => (
                    <tr key={f.id}>
                      <td className="px-3 py-2 font-medium text-[#0F172A]">{f.metric_name}</td>
                      <td className="px-3 py-2 font-mono text-[#475569]">{f.normalized_metric}</td>
                      <td className="px-3 py-2 text-[#0F172A]">{f.value}</td>
                      <td className="px-3 py-2 text-[#475569]">{f.basis} · {f.unit}</td>
                      <td className="px-3 py-2 text-[#475569]">{f.page ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
