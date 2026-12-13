import React from "react";
import { X, AlertTriangle, FileText } from "lucide-react";

export default function SourceInspector({ citationId, citation, onClose }) {
  if (!citation) return null;

  return (
    <aside className="w-96 shrink-0 bg-[#FFFFFF] border-l border-[#E2E8F0] flex flex-col h-full">
      <div className="px-4 py-3.5 border-b border-[#E2E8F0] bg-[#F1F5F9] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#0F766E]" />
          <h3 className="text-sm font-semibold text-[#0F172A]">Source Inspector</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close source inspector"
          className="p-1 rounded hover:bg-[#E2E8F0] text-[#475569]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="px-2 py-1 rounded bg-[#F1F5F9] border border-[#E2E8F0] font-mono text-[#0F172A]">
            {citationId}
          </span>
          {citation.section && (
            <span className="px-2 py-1 rounded bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A]">
              {citation.section}
            </span>
          )}
          {citation.page != null && (
            <span className="px-2 py-1 rounded bg-[#F1F5F9] border border-[#E2E8F0] text-[#475569]">
              Page {citation.page}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0]">
          <div>
            <span className="text-[#475569]">Basis:</span>{" "}
            <span className="font-medium text-[#0F172A] capitalize">{citation.basis}</span>
          </div>
          <div>
            <span className="text-[#475569]">Unit:</span>{" "}
            <span className="font-medium text-[#0F172A]">{citation.unit}</span>
          </div>
        </div>

        {citation.ocr_low_confidence && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-[#D97706]/30 text-xs text-[#D97706]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Low OCR confidence flagged on this scanned page. Verify numbers against original PDF.</span>
          </div>
        )}

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#475569] mb-2">
            Quoted Source Chunk
          </h4>
          <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-sm text-[#0F172A] whitespace-pre-wrap leading-relaxed">
            {citation.text}
          </div>
        </div>
      </div>
    </aside>
  );
}
