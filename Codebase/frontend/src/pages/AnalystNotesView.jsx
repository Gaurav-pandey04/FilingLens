import React, { useEffect, useState } from "react";
import { Download, Save, AlertTriangle } from "lucide-react";
import { api } from "../api/client";

export default function AnalystNotesView({ initialNote }) {
  const [notes, setNotes] = useState([]);
  const [activeNote, setActiveNote] = useState(initialNote || null);
  const [markdown, setMarkdown] = useState(initialNote?.content_markdown || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.listNotes().then((list) => {
      setNotes(list);
      if (!activeNote && list.length > 0) {
        setActiveNote(list[0]);
        setMarkdown(list[0].content_markdown);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (initialNote) {
      setActiveNote(initialNote);
      setMarkdown(initialNote.content_markdown);
    }
  }, [initialNote]);

  async function handleSave() {
    if (!activeNote) return;
    setSaving(true);
    try {
      const updated = await api.updateNote(activeNote.id, {
        title: activeNote.title,
        content_markdown: markdown,
      });
      setActiveNote(updated);
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    } finally {
      setSaving(false);
    }
  }

  function handleExportMarkdown() {
    if (!activeNote) return;
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeNote.title.replace(/[^a-z0-9-_]+/gi, "_")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="p-6 max-w-6xl mx-auto w-full space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-[#0F172A]">Analyst Notes</h2>
          <p className="text-sm text-[#475569]">
            Edit and export Markdown notes citing retrieved chunks. Not investment advice.
          </p>
        </div>
        {activeNote && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white text-sm text-[#0F172A]"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium"
            >
              <Download className="w-4 h-4" />
              Export .md
            </button>
          </div>
        )}
      </div>

      {activeNote?.follow_up_checks?.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-[#D97706]/30 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#D97706]">
            <AlertTriangle className="w-4 h-4" />
            Mandatory Mismatch Follow-up Checks Included
          </div>
          <ul className="list-disc pl-5 text-xs text-[#0F172A] space-y-1">
            {activeNote.follow_up_checks.map((chk, idx) => (
              <li key={idx}>{chk}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-3 space-y-1">
          <div className="text-xs font-semibold uppercase text-[#475569] px-2 py-1">
            Saved Notes
          </div>
          {notes.length === 0 ? (
            <p className="text-xs text-[#475569] p-2">
              Run Claim Checker and click "Draft Analyst Note" to create one.
            </p>
          ) : (
            notes.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setActiveNote(n);
                  setMarkdown(n.content_markdown);
                }}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs ${
                  activeNote?.id === n.id
                    ? "bg-[#0F766E] text-white"
                    : "text-[#0F172A] hover:bg-[#F1F5F9]"
                }`}
              >
                {n.title}
              </button>
            ))
          )}
        </div>

        <div className="md:col-span-3 bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-4">
          {activeNote ? (
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              rows={20}
              className="w-full p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-xs text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
            />
          ) : (
            <div className="py-16 text-center text-sm text-[#475569]">
              Select or generate an analyst note to edit.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
