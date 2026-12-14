import React, { useEffect, useState } from "react";
import { Download, Save, AlertTriangle, Pencil, Check, X, Trash2 } from "lucide-react";
import { noteService } from "../../services/filingLensService";
import MarkdownContent from "../../components/MarkdownContent/MarkdownContent";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";
import styles from "./AnalystNotesView.module.css";

export default function AnalystNotesView({ initialNote }) {
  const [notes, setNotes] = useState([]);
  const [activeNote, setActiveNote] = useState(initialNote || null);
  const [markdown, setMarkdown] = useState(initialNote?.content_markdown || "");
  const [viewMode, setViewMode] = useState("preview"); // preview | edit | split
  const [saving, setSaving] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");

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
      setViewMode("preview");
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

  async function handleRenameSubmit(note) {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingNoteId(null);
      return;
    }
    try {
      const updated = await noteService.updateNote(note.id, {
        title: trimmed,
        content_markdown:
          activeNote?.id === note.id ? markdown : note.content_markdown,
      });
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      if (activeNote?.id === updated.id) {
        setActiveNote(updated);
      }
    } finally {
      setEditingNoteId(null);
      setEditingTitle("");
    }
  }

  const [noteToDelete, setNoteToDelete] = useState(null);
  const [deletingNote, setDeletingNote] = useState(false);

  async function confirmDeleteNote() {
    if (!noteToDelete) return;
    setDeletingNote(true);
    try {
      await noteService.deleteNote(noteToDelete.id);
      const remaining = notes.filter((n) => n.id !== noteToDelete.id);
      setNotes(remaining);
      if (activeNote?.id === noteToDelete.id) {
        const nextNote = remaining[0] || null;
        setActiveNote(nextNote);
        setMarkdown(nextNote ? nextNote.content_markdown : "");
      }
      setNoteToDelete(null);
    } catch {
      // keep state unchanged if delete fails
    } finally {
      setDeletingNote(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.headerRow}>
        <div>
          <h2 className={styles.title}>Analyst Notes</h2>
          <p className={styles.subtitle}>
            Review, edit, and export Markdown notes citing retrieved chunks. Not investment advice.
          </p>
        </div>
        {activeNote && (
          <div className={styles.btnGroup}>
            <div className={styles.viewTabs}>
              <button
                type="button"
                onClick={() => setViewMode("preview")}
                className={`${styles.viewTab} ${viewMode === "preview" ? styles.viewTabActive : ""}`}
              >
                Preview
              </button>
              <button
                type="button"
                onClick={() => setViewMode("edit")}
                className={`${styles.viewTab} ${viewMode === "edit" ? styles.viewTabActive : ""}`}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setViewMode("split")}
                className={`${styles.viewTab} ${viewMode === "split" ? styles.viewTabActive : ""}`}
              >
                Split
              </button>
            </div>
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

      <div className={styles.workspaceGrid} data-tour="notes-workspace">
        <div className={styles.listCard}>
          <div className={styles.listHeading}>Saved Notes</div>
          {notes.length === 0 ? (
            <p className={styles.emptyHint}>
              Verify claims and click "Draft Analyst Note" to create one.
            </p>
          ) : (
            notes.map((n) => {
              const isActive = activeNote?.id === n.id;
              if (editingNoteId === n.id) {
                return (
                  <div key={n.id} className={styles.noteRenameRow}>
                    <input
                      type="text"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRenameSubmit(n);
                        if (e.key === "Escape") {
                          setEditingNoteId(null);
                          setEditingTitle("");
                        }
                      }}
                      autoFocus
                      className={styles.noteRenameInput}
                      aria-label="Edit note title"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameSubmit(n)}
                      className={styles.noteActionIconBtn}
                      title="Save title"
                      aria-label="Save title"
                    >
                      <Check className={styles.iconXs} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(null);
                        setEditingTitle("");
                      }}
                      className={styles.noteActionIconBtn}
                      title="Cancel"
                      aria-label="Cancel rename"
                    >
                      <X className={styles.iconXs} />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={n.id}
                  className={`${styles.noteRow} ${
                    isActive ? styles.noteRowActive : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNote(n);
                      setMarkdown(n.content_markdown);
                    }}
                    className={`${styles.noteItem} ${
                      isActive ? styles.noteItemActive : ""
                    }`}
                    title={n.title}
                  >
                    {n.title}
                  </button>
                  <div className={styles.noteRowActions}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingNoteId(n.id);
                        setEditingTitle(n.title);
                      }}
                      className={styles.noteEditBtn}
                      title="Rename note"
                      aria-label={`Rename ${n.title}`}
                    >
                      <Pencil className={styles.iconXs} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setNoteToDelete(n);
                      }}
                      className={`${styles.noteEditBtn} ${styles.noteDeleteBtn}`}
                      title="Delete note"
                      aria-label={`Delete ${n.title}`}
                    >
                      <Trash2 className={styles.iconXs} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className={styles.editorCard}>
          {activeNote ? (
            viewMode === "preview" ? (
              <div className={styles.previewBox}>
                <MarkdownContent text={markdown} />
              </div>
            ) : viewMode === "edit" ? (
              <textarea
                value={markdown}
                onChange={(e) => setMarkdown(e.target.value)}
                rows={22}
                className={styles.editor}
              />
            ) : (
              <div className={styles.splitGrid}>
                <textarea
                  value={markdown}
                  onChange={(e) => setMarkdown(e.target.value)}
                  rows={22}
                  className={styles.editor}
                />
                <div className={styles.previewBox}>
                  <MarkdownContent text={markdown} />
                </div>
              </div>
            )
          ) : (
            <div className={styles.emptyEditor}>
              Select or generate an analyst note to view and edit.
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(noteToDelete)}
        title="Delete Analyst Note"
        message="Are you sure you want to permanently delete this analyst note?"
        targetName={noteToDelete?.title || ""}
        confirmLabel="Delete Note"
        busy={deletingNote}
        onCancel={() => setNoteToDelete(null)}
        onConfirm={confirmDeleteNote}
      />
    </div>
  );
}
