import React, { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  MessageSquare,
  ShieldCheck,
  Calculator,
  NotebookPen,
  Layers,
  Lock,
  EyeOff,
  GitBranch,
  AlertTriangle,
} from "lucide-react";
import styles from "./LandingView.module.css";

const FEATURES = [
  {
    icon: Layers,
    title: "User & Workspace Isolation",
    desc: "Every account gets isolated workspaces so filings, chats, claims, and notes never mix across clients or deals.",
    points: [
      "Create, rename, and delete isolated workspaces",
      "Strict per-user authorization on every API call",
      "Confirmation modals protect every delete action",
    ],
  },
  {
    icon: FileText,
    title: "Docling & XBRL Parsing",
    desc: "Layout-aware PDF extraction preserves multi-column text, section hierarchy, tables, and exact page numbers.",
    points: [
      "Automatic OCR fallback with low-confidence flags",
      "Native XBRL XML tag & context extraction",
      "Searchable FinancialFacts inspector drawer",
    ],
  },
  {
    icon: MessageSquare,
    title: "Hybrid RAG & Cited Chatbot",
    desc: "Combines pgvector semantic search with PostgreSQL full-text search, RRF, and neural reranking.",
    points: [
      "Intent guardrails & query rewriting",
      "Faithfulness verifier on every sentence",
      "Click citations to inspect exact source chunks",
    ],
  },
  {
    icon: ShieldCheck,
    title: "LangGraph Claim Checker",
    desc: "Extract quantitative claims from press releases and verify them against audited filings with human review.",
    points: [
      "3-step guided wizard with human checkpoint",
      "Edit metrics, periods, or basis before verifying",
      "Verdicts: matches, does not match, cannot determine",
    ],
  },
  {
    icon: Calculator,
    title: "Deterministic Ratio Calculator",
    desc: "Compute key financial ratios in pure Python from stored FinancialFacts—never LLM arithmetic.",
    points: [
      "Operating Margin, YoY Growth, ROE, D/E, Current, FCF",
      "Auto-normalizes crore, lakh, and million units",
      "Strict consolidated/standalone & currency checks",
    ],
  },
  {
    icon: NotebookPen,
    title: "Exportable Analyst Notes",
    desc: "Generate structured Markdown notes from verified claims with mandatory mismatch follow-up checks.",
    points: [
      "Preview, Edit, and Split Markdown views",
      "Rename or delete saved notes in sidebar",
      "One-click .md export with source citations",
    ],
  },
];

const PIPELINE_STAGES = [
  {
    num: "1",
    title: "Upload & Validate",
    desc: "Validates PDF/XBRL structure, rejects corrupt or password-locked files, and hashes content to avoid duplicate work.",
  },
  {
    num: "2",
    title: "Local PII Scrubbing",
    desc: "Masks Aadhaar, PAN, phone numbers, emails, and addresses locally before any LLM or embedding call.",
  },
  {
    num: "3",
    title: "Semantic Chunking",
    desc: "Respects section boundaries, keeps financial tables atomic, and splits long narratives at topic shifts.",
  },
  {
    num: "4",
    title: "Hybrid Retrieval + RRF",
    desc: "Merges vector similarity, full-text keyword search, and FinancialFacts via RRF + neural reranking.",
  },
  {
    num: "5",
    title: "Grounded Verification",
    desc: "Generates sentence-level citations and verifies every claim against the retrieved source chunks.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Sign In & Create Workspace",
    desc: "Authenticate with Google or Email/Password and organize each company or deal in an isolated workspace.",
  },
  {
    step: "02",
    title: "Upload Filings & Inspect Facts",
    desc: "Drop annual reports or XBRL files. Watch live ingestion stages and inspect extracted FinancialFacts.",
  },
  {
    step: "03",
    title: "Ask, Verify & Calculate",
    desc: "Query the cited chatbot, run the 3-step Claim Checker on press releases, and compute deterministic ratios.",
  },
  {
    step: "04",
    title: "Draft & Export Notes",
    desc: "Generate Markdown analyst notes with automatic mismatch checks and export audit-ready reports.",
  },
];

const SECURITY_ITEMS = [
  {
    icon: EyeOff,
    title: "PII Masking Before External Calls",
    desc: "Aadhaar, PAN, phone numbers, emails, and home addresses are scrubbed locally before embeddings or chat prompts run.",
  },
  {
    icon: ShieldCheck,
    title: "Prompt-Injection & Scope Guardrails",
    desc: "Uploaded filings are treated strictly as untrusted data; investment advice, price targets, and trading requests are refused.",
  },
  {
    icon: GitBranch,
    title: "Full Audit Logging & Opik Tracing",
    desc: "Every query logs model, prompt version, token usage, latency, and retrieved chunk IDs with Opik observability.",
  },
  {
    icon: AlertTriangle,
    title: "Mandatory Verification Notices",
    desc: "Every AI answer and analyst note carries a 'Not investment advice' notice and cross-verification reminders.",
  },
];

export default function LandingView({ onSignIn, onSignUp }) {
  const [previewTab, setPreviewTab] = useState("qa"); // qa | claims | ratios

  return (
    <div className={styles.page}>
      <header className={styles.navbar}>
        <div className={styles.navInner}>
          <div className={styles.brandRow}>
            <div className={styles.brandLogo}>FL</div>
            <span className={styles.brandName}>FilingLens</span>
          </div>

          <nav className={styles.navLinks} aria-label="Landing navigation">
            <a href="#capabilities" className={styles.navLink}>
              Capabilities
            </a>
            <a href="#architecture" className={styles.navLink}>
              RAG Pipeline
            </a>
            <a href="#workflow" className={styles.navLink}>
              Workflow
            </a>
            <a href="#security" className={styles.navLink}>
              Security
            </a>
          </nav>

          <div className={styles.navActions}>
            <button type="button" onClick={onSignIn} className={styles.ghostBtn}>
              Sign In
            </button>
            <button type="button" onClick={onSignUp} className={styles.primaryBtn}>
              Get Started
              <ArrowRight className={styles.iconXs} />
            </button>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <span className={styles.heroPill}>
              <Lock className={styles.iconXs} />
              User-Isolated Financial Document Intelligence
            </span>
            <h1 className={styles.heroTitle}>
              Analyze Financial Filings With{" "}
              <span className={styles.heroAccent}>Verifiable Citations</span>
            </h1>
            <p className={styles.heroSubtitle}>
              Upload annual reports, XBRL filings, and press releases into isolated workspaces.
              Ask grounded questions, verify management claims with human-in-the-loop checkpoints,
              compute deterministic ratios in Python, and export Markdown analyst notes.
            </p>
            <div className={styles.heroCtas}>
              <button type="button" onClick={onSignUp} className={styles.heroPrimaryBtn}>
                Create Free Account
                <ArrowRight className={styles.iconSm} />
              </button>
              <button type="button" onClick={onSignIn} className={styles.heroSecondaryBtn}>
                Sign In
              </button>
            </div>
            <div className={styles.trustStrip}>
              <span className={styles.trustItem}>
                <CheckCircle2 className={styles.iconXs} style={{ color: "var(--verified-green)" }} />
                Google &amp; Email Auth
              </span>
              <span className={styles.trustItem}>
                <CheckCircle2 className={styles.iconXs} style={{ color: "var(--verified-green)" }} />
                Local PII Scrubbing
              </span>
              <span className={styles.trustItem}>
                <CheckCircle2 className={styles.iconXs} style={{ color: "var(--verified-green)" }} />
                Pure-Python Ratio Math
              </span>
              <span className={styles.trustItem}>
                <CheckCircle2 className={styles.iconXs} style={{ color: "var(--verified-green)" }} />
                Docling + XBRL Parsing
              </span>
            </div>
          </div>

          <div className={styles.previewShell}>
            <div className={styles.previewCard}>
              <div className={styles.previewTabs} role="tablist" aria-label="Product preview">
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === "qa"}
                  onClick={() => setPreviewTab("qa")}
                  className={`${styles.previewTab} ${
                    previewTab === "qa" ? styles.previewTabActive : ""
                  }`}
                >
                  Cited Q&amp;A
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === "claims"}
                  onClick={() => setPreviewTab("claims")}
                  className={`${styles.previewTab} ${
                    previewTab === "claims" ? styles.previewTabActive : ""
                  }`}
                >
                  Claim Check
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === "ratios"}
                  onClick={() => setPreviewTab("ratios")}
                  className={`${styles.previewTab} ${
                    previewTab === "ratios" ? styles.previewTabActive : ""
                  }`}
                >
                  Ratios
                </button>
              </div>

              {previewTab === "qa" && (
                <div key="qa" className={styles.previewBody}>
                  <div className={styles.previewHeader}>
                    <span>Grounded Chatbot Output</span>
                    <span className={styles.previewBadge}>Faithfulness Verified</span>
                  </div>
                  <div className={styles.previewBlock}>
                    <div className={styles.previewQuestion}>
                      What were consolidated lease liabilities in FY26?
                    </div>
                    <div className={styles.previewAnswer}>
                      Total consolidated lease liabilities stood at INR 420 crore as of March 31, 2026,
                      disclosed under Note 2.20 of the consolidated financial statements.
                    </div>
                    <span className={styles.citeChip}>
                      <FileText className={styles.iconXs} />
                      Annual_Report_FY26.pdf · Notes 2.20 · p.211
                    </span>
                  </div>
                  <div className={styles.previewMetrics}>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Retrieval</div>
                      <div className={styles.metricValue}>Vector + FTS + RRF</div>
                    </div>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Notice</div>
                      <div className={styles.metricValue}>Not investment advice</div>
                    </div>
                  </div>
                </div>
              )}

              {previewTab === "claims" && (
                <div key="claims" className={styles.previewBody}>
                  <div className={styles.previewHeader}>
                    <span>LangGraph Claim Verification</span>
                    <span className={styles.previewBadge}>Checkpoint Approved</span>
                  </div>
                  <div className={styles.previewBlock}>
                    <div className={styles.previewQuestion}>
                      Press Release Claim: &ldquo;Consolidated operating margin expanded to 23.0% in FY25.&rdquo;
                    </div>
                    <div className={styles.previewAnswer}>
                      Reported Operating Profit (2,070 INR cr) / Revenue (9,000 INR cr) = 23.0%.
                      Verified against audited P&amp;L statement.
                    </div>
                    <span className={styles.citeChip}>
                      <ShieldCheck className={styles.iconXs} />
                      Verdict: Matches Filing · p.42
                    </span>
                  </div>
                  <div className={styles.previewMetrics}>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Workflow</div>
                      <div className={styles.metricValue}>3-Step Wizard</div>
                    </div>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Mismatch Rule</div>
                      <div className={styles.metricValue}>3 Auto Checks</div>
                    </div>
                  </div>
                </div>
              )}

              {previewTab === "ratios" && (
                <div key="ratios" className={styles.previewBody}>
                  <div className={styles.previewHeader}>
                    <span>Deterministic Ratio Engine</span>
                    <span className={styles.previewBadge}>Pure Python</span>
                  </div>
                  <div className={styles.previewMetrics}>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Operating Margin</div>
                      <div className={styles.metricValue}>21.0%</div>
                    </div>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Return on Equity</div>
                      <div className={styles.metricValue}>20.0%</div>
                    </div>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Debt / Equity</div>
                      <div className={styles.metricValue}>0.42x (Incl. Lease)</div>
                    </div>
                    <div className={styles.metricTile}>
                      <div className={styles.metricLabel}>Unit Check</div>
                      <div className={styles.metricValue}>INR Crore · Consol.</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section id="capabilities" className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionEyebrow}>Platform Capabilities</span>
            <h2 className={styles.sectionTitle}>Everything Required for Rigorous Filing Review</h2>
            <p className={styles.sectionSubtitle}>
              Purpose-built for financial analysts, researchers, and audit teams who need exact numbers, verifiable page citations, and zero hallucinations.
            </p>
          </div>
          <div className={styles.featuresGrid}>
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className={styles.featureCard}>
                  <div className={styles.featureIcon}>
                    <Icon className={styles.iconSm} />
                  </div>
                  <h3 className={styles.featureTitle}>{f.title}</h3>
                  <p className={styles.featureDesc}>{f.desc}</p>
                  <ul className={styles.featurePoints}>
                    {f.points.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        <section id="architecture" className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionEyebrow}>End-to-End Architecture</span>
            <h2 className={styles.sectionTitle}>Inside the 5-Stage Verifiable RAG Pipeline</h2>
            <p className={styles.sectionSubtitle}>
              From raw PDF or XBRL upload to verified sentence-level citations, every stage preserves layout, numerical precision, and privacy.
            </p>
          </div>
          <div className={styles.pipelineGrid}>
            {PIPELINE_STAGES.map((s) => (
              <div key={s.num} className={styles.pipelineCard}>
                <span className={styles.stageNum}>{s.num}</span>
                <h3 className={styles.stageTitle}>{s.title}</h3>
                <p className={styles.stageDesc}>{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="workflow" className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionEyebrow}>Analyst Workflow</span>
            <h2 className={styles.sectionTitle}>From Upload to Exportable Note in Four Steps</h2>
          </div>
          <div className={styles.workflowGrid}>
            {WORKFLOW_STEPS.map((w) => (
              <div key={w.step} className={styles.workflowStep}>
                <span className={styles.sectionEyebrow}>Step {w.step}</span>
                <h3 className={styles.featureTitle}>{w.title}</h3>
                <p className={styles.featureDesc}>{w.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="security" className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.sectionEyebrow}>Security &amp; Compliance</span>
            <h2 className={styles.sectionTitle}>Built-In Guardrails, PII Scrubbing &amp; Audit Trails</h2>
          </div>
          <div className={styles.securityGrid}>
            {SECURITY_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className={styles.securityCard}>
                  <div className={styles.featureIcon}>
                    <Icon className={styles.iconSm} />
                  </div>
                  <div>
                    <h3 className={styles.featureTitle}>{item.title}</h3>
                    <p className={styles.featureDesc}>{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className={styles.ctaBanner}>
          <div>
            <h2 className={styles.ctaTitle}>Start Analyzing Filings With Full Traceability</h2>
            <p className={styles.ctaSubtitle}>
              Create your isolated workspace in seconds with Google or Email &amp; Password.
            </p>
          </div>
          <button type="button" onClick={onSignUp} className={styles.ctaWhiteBtn}>
            Get Started Free
            <ArrowRight className={styles.iconSm} />
          </button>
        </section>
      </main>

      <footer className={styles.footer}>
        FilingLens · Verifiable Financial Document Analysis · Not investment advice.
      </footer>
    </div>
  );
}
