import React, { useEffect, useState } from "react";
import { X, Table2, Search, Copy, Check } from "lucide-react";
import styles from "./FactsInspector.module.css";

const METRIC_META = {
  revenue: { label: "Revenue", category: "P&L" },
  operating_profit: { label: "Operating Profit (EBIT)", category: "P&L" },
  net_profit: { label: "Net Profit (PAT)", category: "P&L" },
  total_equity: { label: "Total Equity", category: "Balance Sheet" },
  opening_equity: { label: "Opening Equity", category: "Balance Sheet" },
  closing_equity: { label: "Closing Equity", category: "Balance Sheet" },
  total_debt: { label: "Total Debt", category: "Balance Sheet" },
  current_assets: { label: "Current Assets", category: "Balance Sheet" },
  current_liabilities: { label: "Current Liabilities", category: "Balance Sheet" },
  operating_cash_flow: { label: "Operating Cash Flow", category: "Cash Flow" },
  capex: { label: "Capital Expenditure", category: "Cash Flow" },
};

const CATEGORIES = ["All", "P&L", "Balance Sheet", "Cash Flow"];

function formatNumber(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return String(val ?? "—");
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(Number(val));
}

export default function FactsInspector({ filename, facts, loading, onClose }) {
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState("All");
  const [copiedId, setCopiedId] = useState(null);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const allFacts = facts || [];
  const query = filter.trim().toLowerCase();

  const filteredFacts = allFacts.filter((f) => {
    const meta = METRIC_META[f.normalized_metric] || {
      label: f.normalized_metric,
      category: "Other",
    };
    if (category !== "All" && meta.category !== category) return false;
    if (!query) return true;
    return (
      meta.label.toLowerCase().includes(query) ||
      (f.metric_name || "").toLowerCase().includes(query) ||
      (f.normalized_metric || "").toLowerCase().includes(query) ||
      (f.section || "").toLowerCase().includes(query)
    );
  });

  const primaryBasis = allFacts[0]?.basis || "consolidated";
  const primaryUnit = allFacts[0]?.unit || "INR crore";

  function handleCopy(fact) {
    const text = `${fact.value} ${fact.unit}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(fact.id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  return (
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Financial facts for ${filename}`}
    >
      <aside className={styles.drawer}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.iconBadge}>
              <Table2 className={styles.iconSm} />
            </div>
            <div>
              <h3 className={styles.title}>Extracted Financial Facts</h3>
              <p className={styles.subtitle}>{filename}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close facts inspector"
            className={styles.closeBtn}
          >
            <X className={styles.iconSm} />
          </button>
        </div>

        <div className={styles.summaryStrip}>
          <span className={styles.summaryPill}>
            Showing <span className={styles.summaryValue}>{filteredFacts.length}</span>{" "}
            {filteredFacts.length === 1 ? "fact" : "facts"}
          </span>
          {allFacts.length > 0 && (
            <>
              <span className={styles.summaryPill}>
                Basis: <span className={styles.summaryValue}>{primaryBasis}</span>
              </span>
              <span className={styles.summaryPill}>
                Unit: <span className={styles.summaryValue}>{primaryUnit}</span>
              </span>
            </>
          )}
        </div>

        <div className={styles.controls}>
          <div className={styles.searchWrap}>
            <Search className={styles.searchIcon} />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search revenue, debt, equity, section..."
              className={styles.searchInput}
            />
            {filter && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilter("")}
                className={styles.clearSearchBtn}
              >
                <X className={styles.iconXs} />
              </button>
            )}
          </div>

          <div className={styles.categoryTabs}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`${styles.catTab} ${category === cat ? styles.catTabActive : ""}`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.body}>
          {loading ? (
            <div className={styles.emptyState}>Loading extracted financial facts...</div>
          ) : filteredFacts.length === 0 ? (
            <div className={styles.emptyState}>
              {allFacts.length > 0
                ? "No facts match your current search or category filter."
                : "No structured financial facts extracted for this document yet."}
            </div>
          ) : (
            filteredFacts.map((f) => {
              const meta = METRIC_META[f.normalized_metric] || {
                label: f.normalized_metric,
                category: "Other",
              };
              const isCopied = copiedId === f.id;
              return (
                <div key={f.id} className={styles.factCard}>
                  <div className={styles.cardTop}>
                    <div className={styles.cardLabels}>
                      <span className={styles.canonicalTitle}>{meta.label}</span>
                      <span className={styles.sourceMetric}>
                        Source label: {f.metric_name}
                      </span>
                    </div>

                    <div className={styles.valueBlock}>
                      <div>
                        <span className={styles.valueText}>{formatNumber(f.value)}</span>{" "}
                        <span className={styles.unitText}>{f.unit}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(f)}
                        className={styles.copyBtn}
                        title="Copy value"
                      >
                        {isCopied ? (
                          <>
                            <Check className={styles.iconXs} /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className={styles.iconXs} /> Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className={styles.cardMeta}>
                    <span className={styles.metaTag}>{meta.category}</span>
                    <span className={styles.metaTag}>{f.basis}</span>
                    {f.fiscal_year && <span className={styles.metaTag}>{f.fiscal_year}</span>}
                    {f.page != null && <span className={styles.metaTag}>Page {f.page}</span>}
                    {f.section && <span className={styles.metaTag}>{f.section}</span>}
                    {f.includes_lease_liabilities !== null &&
                      f.includes_lease_liabilities !== undefined && (
                        <span className={styles.leaseTag}>
                          {f.includes_lease_liabilities ? "Includes leases" : "Excludes leases"}
                        </span>
                      )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className={styles.footer}>
          Extracted from filing tables/XBRL. Always cross-verify figures against the original document.
        </div>
      </aside>
    </div>
  );
}
