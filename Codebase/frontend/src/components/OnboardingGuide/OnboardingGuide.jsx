import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Compass,
  Layers,
  UploadCloud,
  TableProperties,
  MessageSquare,
  ShieldCheck,
  Calculator,
  NotebookPen,
  ArrowRight,
  ArrowLeft,
  X,
  Check,
  MapPin,
} from "lucide-react";
import styles from "./OnboardingGuide.module.css";

const GUIDE_STEPS = [
  {
    id: "navigation",
    shortLabel: "1. Nav",
    tab: null,
    target: "sidebar-nav",
    fallbackTarget: "nav-documents",
    locationLabel: "Left Sidebar → Main Navigation",
    icon: Compass,
    title: "Step 1 · Platform Navigation",
    tagline:
      "FilingLens follows a top-to-bottom analyst workflow from document ingestion to exportable notes.",
    highlights: [
      "Use the 5 tabs in the left sidebar to move between Documents, Financial Chatbot, Claim Checker, Ratio Calculator, and Analyst Notes.",
      "You can collapse the sidebar anytime or reopen this Platform Guide from the bottom-left.",
    ],
    nextHint: "Start by selecting or creating an isolated Workspace.",
  },
  {
    id: "workspaces",
    shortLabel: "2. Workspace",
    tab: null,
    target: "workspace-switcher",
    fallbackTarget: "sidebar-nav",
    locationLabel: "Left Sidebar → Workspace Switcher",
    icon: Layers,
    title: "Step 2 · Isolated Workspaces",
    tagline:
      "Keep each company, deal, or fiscal review completely isolated inside its own workspace.",
    highlights: [
      "Documents, chat sessions, claim checks, ratios, and analyst notes are strictly scoped to the active workspace.",
      "Create new workspaces, switch between them, rename inline, or delete with confirmation.",
    ],
    nextHint: "Next, upload annual reports or XBRL filings into your workspace.",
  },
  {
    id: "upload",
    shortLabel: "3. Upload",
    tab: "documents",
    target: "documents-upload",
    fallbackTarget: "nav-documents",
    locationLabel: "Documents Tab → Upload & Metadata Bar",
    icon: UploadCloud,
    title: "Step 3 · Upload Financial Filings",
    tagline:
      "Tag your filing's Company, Fiscal Year, and Basis, then drop PDF or XBRL files to start ingestion.",
    highlights: [
      "PDFs are parsed with Docling (+ OCR fallback for scans); XBRL filings extract structured tags directly.",
      "PII is scrubbed locally before semantic chunking and embedding, with live stage & page progress.",
    ],
    nextHint: "Once Ready, inspect your filings and extracted facts below.",
  },
  {
    id: "facts",
    shortLabel: "4. Facts",
    tab: "documents",
    target: "documents-table",
    fallbackTarget: "nav-documents",
    locationLabel: "Documents Tab → Uploaded Filings Table",
    icon: TableProperties,
    title: "Step 4 · Inspect Filings & FinancialFacts",
    tagline:
      "Manage ready filings, retry failed embeddings from the last stage, or inspect structured numerical facts.",
    highlights: [
      "Click Facts on any ready filing to open the searchable FinancialFacts drawer (revenue, profit, debt, assets, equity).",
      "Deleting any document requires explicit confirmation and removes its chunks, embeddings, facts, and traces.",
    ],
    nextHint: "Now ask questions in the Financial Chatbot or verify management claims.",
  },
  {
    id: "chat",
    shortLabel: "5. Chatbot",
    tab: "chat",
    target: "chat-sessions",
    fallbackTarget: "nav-chat",
    locationLabel: "Financial Chatbot → Sessions & Source Inspector",
    icon: MessageSquare,
    title: "Step 5 · Financial Chatbot & Citations",
    tagline:
      "Start a document-scoped chat session with conversation memory and verifiable sentence-level citations.",
    highlights: [
      "Pin, rename, or delete chat sessions in the left sessions pane.",
      "Click any inline citation pill (filename · section · p.X) to open the Source Inspector and verify the exact quoted text.",
    ],
    nextHint: "Next, verify management claims from press releases against your filings.",
  },
  {
    id: "claims",
    shortLabel: "6. Claims",
    tab: "claims",
    target: "claims-stepper",
    fallbackTarget: "nav-claims",
    locationLabel: "Claim Checker → 3-Step Verification Wizard",
    icon: ShieldCheck,
    title: "Step 6 · Verify Management Claims",
    tagline:
      "Cross-check press release or presentation statements against audited filings in 3 guided steps.",
    highlights: [
      "Step 1: Paste text, upload a press release, or pick an existing filing, then select reference filings.",
      "Step 2 & 3: Review/edit extracted claims at the checkpoint before verifying verdicts and drafting an Analyst Note.",
    ],
    nextHint: "You can also compute exact financial ratios deterministically.",
  },
  {
    id: "ratios",
    shortLabel: "7. Ratios",
    tab: "ratios",
    target: "ratios-form",
    fallbackTarget: "nav-ratios",
    locationLabel: "Ratio Calculator → Pure-Python Computation",
    icon: Calculator,
    title: "Step 7 · Deterministic Ratio Calculator",
    tagline:
      "Compute Operating Margin, YoY Growth, ROE, Debt-to-Equity, Current Ratio, and Free Cash Flow in pure Python.",
    highlights: [
      "Reads normalized FinancialFact rows for the selected fiscal year and prior year—never uses LLM math.",
      "Enforces matching basis and currency, and shows the exact inputs used on every ratio card.",
    ],
    nextHint: "Finally, review, edit, and export your Analyst Notes.",
  },
  {
    id: "notes",
    shortLabel: "8. Notes",
    tab: "notes",
    target: "notes-workspace",
    fallbackTarget: "nav-notes",
    locationLabel: "Analyst Notes → Saved Notes & Markdown Editor",
    icon: NotebookPen,
    title: "Step 8 · Analyst Notes & Export",
    tagline:
      "Review, edit, rename, or export formatted Markdown notes citing retrieved filing sections and pages.",
    highlights: [
      "Automatically appends the 3 mandatory follow-up checks whenever any claim mismatch is detected.",
      "Switch between Preview, Edit, and Split views, manage notes in the sidebar, and export .md files.",
    ],
    nextHint: "You're all set! Click Get Started to begin analyzing filings.",
  },
];

function computePlacement(rect, cardEl) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardW = cardEl?.offsetWidth || Math.min(408, vw - 32);
  const cardH = Math.min(cardEl?.offsetHeight || 410, vh - 32);
  const gap = 14;

  const clampTop = (t) => Math.max(16, Math.min(t, vh - cardH - 16));
  const clampLeft = (l) => Math.max(16, Math.min(l, vw - cardW - 16));

  if (rect.left < 280 && rect.right + gap + cardW < vw - 16) {
    return {
      top: clampTop(rect.top),
      left: clampLeft(rect.right + gap),
      arrow: "left",
    };
  }
  if (rect.bottom + gap + cardH <= vh - 16) {
    return {
      top: clampTop(rect.bottom + gap),
      left: clampLeft(rect.left),
      arrow: "top",
    };
  }
  if (rect.top - gap - cardH >= 16) {
    return {
      top: clampTop(rect.top - gap - cardH),
      left: clampLeft(rect.left),
      arrow: "bottom",
    };
  }
  if (rect.right + gap + cardW <= vw - 16) {
    return {
      top: clampTop(rect.top),
      left: clampLeft(rect.right + gap),
      arrow: "left",
    };
  }
  // Dock cleanly in bottom-right corner so wide cards (like Step 3 Upload) remain unobstructed
  return {
    top: clampTop(vh - cardH - 20),
    left: clampLeft(vw - cardW - 20),
    arrow: null,
  };
}

export default function OnboardingGuide({ open, onNavigateTab, onComplete }) {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [placement, setPlacement] = useState(null);
  const cardRef = useRef(null);

  const step = GUIDE_STEPS[stepIdx];
  const Icon = step.icon;
  const isLast = stepIdx === GUIDE_STEPS.length - 1;
  const progressPct = ((stepIdx + 1) / GUIDE_STEPS.length) * 100;

  const measureTarget = useCallback(() => {
    if (!open) return;
    const primary = document.querySelector(`[data-tour="${step.target}"]`);
    const fallback = step.fallbackTarget
      ? document.querySelector(`[data-tour="${step.fallbackTarget}"]`)
      : null;
    const el = primary || fallback;
    if (!el) {
      setTargetRect(null);
      setPlacement(null);
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) {
      setTargetRect(null);
      setPlacement(null);
      return;
    }
    el.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    const padded = {
      top: Math.max(4, r.top - 6),
      left: Math.max(4, r.left - 6),
      width: r.width + 12,
      height: r.height + 12,
      right: r.right + 6,
      bottom: r.bottom + 6,
    };
    setTargetRect(padded);
    setPlacement(computePlacement(padded, cardRef.current));
  }, [open, step.target, step.fallbackTarget]);

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    if (step.tab) {
      onNavigateTab?.(step.tab);
    }
    const timer1 = setTimeout(measureTarget, 80);
    const timer2 = setTimeout(measureTarget, 180);
    window.addEventListener("resize", measureTarget);
    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      window.removeEventListener("resize", measureTarget);
    };
  }, [open, stepIdx, step.tab, onNavigateTab, measureTarget]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape") onComplete?.();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onComplete]);

  if (!open) return null;

  const cardNode = (
    <div
      ref={cardRef}
      className={`${styles.card} ${placement ? styles.cardFloating : ""}`}
      style={placement ? { top: `${placement.top}px`, left: `${placement.left}px` } : undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-step-title"
    >
      {placement?.arrow && (
        <div
          className={`${styles.arrow} ${
            placement.arrow === "left"
              ? styles.arrowLeft
              : placement.arrow === "top"
              ? styles.arrowTop
              : styles.arrowBottom
          }`}
        />
      )}

      <div className={styles.progressTrack}>
        <div className={styles.progressFill} style={{ width: `${progressPct}%` }} />
      </div>

      <div className={styles.topBar}>
        <div className={styles.badgeRow}>
          <span className={styles.stepBadge}>
            Step {stepIdx + 1} of {GUIDE_STEPS.length}
          </span>
          <span className={styles.tourTitle}>Workflow Guide</span>
        </div>
        <button type="button" onClick={onComplete} className={styles.skipBtn}>
          Skip Tour
          <X className={styles.iconXs} />
        </button>
      </div>

      <div key={step.id} className={styles.body}>
        <div className={styles.flowRail} aria-label="Workflow steps">
          {GUIDE_STEPS.map((s, idx) => {
            const isDone = idx < stepIdx;
            const isActive = idx === stepIdx;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`${styles.flowPill} ${
                  isActive ? styles.flowPillActive : isDone ? styles.flowPillDone : ""
                }`}
              >
                {s.shortLabel}
              </button>
            );
          })}
        </div>

        <div className={styles.locationPill}>
          <MapPin className={styles.iconXs} style={{ color: "var(--brand-emerald)" }} />
          <span>{step.locationLabel}</span>
        </div>

        <div className={styles.heroRow}>
          <div className={styles.iconCircle}>
            <Icon className={styles.iconMd} />
          </div>
          <div>
            <h2 id="onboarding-step-title" className={styles.stepHeading}>
              {step.title}
            </h2>
            <p className={styles.stepTagline}>{step.tagline}</p>
          </div>
        </div>

        <div className={styles.highlightsBox}>
          <span className={styles.highlightsTitle}>What it does</span>
          <ul className={styles.highlightsList}>
            {step.highlights.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>

        <div className={styles.nextInFlow}>
          <strong>Workflow Flow:</strong> {step.nextHint}
        </div>
      </div>

      <div className={styles.footer}>
        <div className={styles.dots} aria-label="Guide steps">
          {GUIDE_STEPS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIdx(idx)}
              aria-label={`Go to ${s.title}`}
              className={`${styles.dot} ${idx === stepIdx ? styles.dotActive : ""}`}
            />
          ))}
        </div>

        <div className={styles.navBtns}>
          {stepIdx > 0 && (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className={styles.secondaryBtn}
            >
              <ArrowLeft className={styles.iconXs} />
              Back
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onComplete?.();
              } else {
                setStepIdx((i) => Math.min(GUIDE_STEPS.length - 1, i + 1));
              }
            }}
            className={styles.primaryBtn}
          >
            {isLast ? (
              <>
                <Check className={styles.iconXs} />
                Get Started
              </>
            ) : (
              <>
                Next
                <ArrowRight className={styles.iconXs} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  if (!targetRect) {
    return <div className={styles.centeredBackdrop}>{cardNode}</div>;
  }

  return (
    <div className={styles.overlayLayer}>
      <div className={styles.clickBlocker} onClick={onComplete} />
      <div
        className={styles.spotlight}
        style={{
          top: `${targetRect.top}px`,
          left: `${targetRect.left}px`,
          width: `${targetRect.width}px`,
          height: `${targetRect.height}px`,
        }}
      />
      {cardNode}
    </div>
  );
}
