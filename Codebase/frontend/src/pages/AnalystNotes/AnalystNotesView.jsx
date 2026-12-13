import React, { useEffect, useState } from "react";
import { Download, Save, AlertTriangle } from "lucide-react";
import { noteService } from "../../services/filingLensService";
import styles from "./AnalystNotesView.module.css";

export default function AnalystNotesView({ initialNote }) {
  const [notes, setNotes] = useState([]);
  const [activeNote, setActiveNote] = useState(initialNote || null);
  const [markdown, setMarkdown] = useState(initialNote?.content_markdown || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    noteService
      .listNotes()
      .then((list) => {
        setNotes(list);
        if (!activeNote && list.length > 0) {
          setActiveNote(list[0]);
          setMarkdown(list[0].content_markdown);
        }
      })
      .catch(() => {});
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
      const updated = await noteService.updateNote(activeNote.id, {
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
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div>
          <h2 className={styles.title}>Analyst Notes</h2>
          <p className={styles.subtitle}>
            Edit and export Markdown notes citing retrieved chunks. Not investment advice.
          </p>
        </div>
        {activeNote && (
          <div className={styles.btnGroup}>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className={styles.secondaryBtn}
            >
              <Save className={styles.iconSm} />
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className={styles.primaryBtn}
            >
              <Download className={styles.iconSm} />
              Export .md
            </button>
          </div>
        )}
      </div>

      <div className={styles.aiBanner}>
        AI-generated draft · Cross-verify all figures, citations, and mandatory follow-up checks against original filings before exporting · Not investment advice.
      </div>

      {activeNote?.follow_up_checks?.length > 0 && (
        <div className={styles.checksBanner}>
          <div className={styles.checksHeader}>
            <AlertTriangle className={styles.iconSm} />
            Mandatory Mismatch Follow-up Checks Included
          </div>
          <ul className={styles.checksList}>
            {activeNote.follow_up_checks.map((chk, idx) => (
              <li key={idx}>{chk}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.workspaceGrid}>
        <div className={styles.listCard}>
          <div className={styles.listHeading}>Saved Notes</div>
          {notes.length === 0 ? (
            <p className={styles.emptyHint}>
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
                className={`${styles.noteItem} ${
                  activeNote?.id === n.id ? styles.noteItemActive : ""
                }`}
              >
                {n.title}
              </button>
            ))
          )}
        </div>

        <div className={styles.editorCard}>
          {activeNote ? (
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              rows={20}
              className={styles.editor}
            />
          ) : (
            <div className={styles.emptyEditor}>
              Select or generate an analyst note to edit.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
