import React, { useEffect } from "react";
import { X, AlertTriangle, FileText } from "lucide-react";
import styles from "./SourceInspector.module.css";

function renderInline(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className={styles.mdCode}>
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = trimmed.replace(/^\||\|$/g, "").split("|");
  return cells.length >= 1 && cells.every((c) => /^[\s:-]+$/.test(c) && c.includes("-"));
}

function parseTableRow(line) {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}

function MarkdownContent({ text }) {
  const lines = String(text || "").split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown pipe table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className={styles.mdTableWrap}>
          <table className={styles.mdTable}>
            <thead className={styles.mdThead}>
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className={styles.mdTh}>
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className={styles.mdTr}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className={styles.mdTd}>
                      {renderInline(row[cIdx] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h5 key={`h3-${i}`} className={styles.mdH3}>
          {renderInline(trimmed.slice(4))}
        </h5>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith("## ")) {
      blocks.push(
        <h4 key={`h2-${i}`} className={styles.mdH2}>
          {renderInline(trimmed.slice(3))}
        </h4>
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith("# ")) {
      blocks.push(
        <h3 key={`h1-${i}`} className={styles.mdH1}>
          {renderInline(trimmed.slice(2))}
        </h3>
      );
      i += 1;
      continue;
    }

    // Bullet lists
    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className={styles.mdList}>
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Paragraph
    const paraLines = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("#") &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className={styles.mdPara}>
        {renderInline(paraLines.join(" "))}
      </p>
    );
  }

  return <div className={styles.quoteBox}>{blocks}</div>;
}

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
            <MarkdownContent text={citation.text} />
          </div>
        </div>
      </aside>
    </div>
  );
}
