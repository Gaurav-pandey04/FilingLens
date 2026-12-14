import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  FileSearch,
  MessageSquare,
  RefreshCw,
} from "lucide-react";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { documentService } from "../../services/filingLensService";
import SourceInspector from "../../components/SourceInspector/SourceInspector";
import styles from "./BalanceSheetView.module.css";

const ASSET_COLORS = [
  "#0F766E",
  "#0D9488",
  "#14B8A6",
  "#0284C7",
  "#2563EB",
  "#6366F1",
  "#059669",
  "#64748B",
  "#94A3B8",
];

const FUNDING_COLORS = [
  "#0F766E",
  "#D97706",
  "#EA580C",
  "#DC2626",
  "#64748B",
];

const UNEXPLAINED_COLOR = "#CBD5E1";

function formatNumber(val, unit = "") {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return "Not found";
  }
  const formatted = Number(val).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });
  return unit ? `${formatted} ${unit}` : formatted;
}

function formatChange(seg, unit = "") {
  if (seg.change === null || seg.change === undefined) {
    return "Not found";
  }
  const sign = seg.change > 0 ? "+" : "";
  const pct =
    seg.change_pct !== null && seg.change_pct !== undefined
      ? ` (${sign}${seg.change_pct.toFixed(2)}%)`
      : "";
  return `${sign}${formatNumber(seg.change, unit)}${pct}`;
}

function buildChartRows(segments, unexplainedCurrent, unexplainedPrev, currLabel, prevLabel) {
  const presentSegments = segments.filter((s) => s.value !== null && s.value > 0);
  const currRow = { period: currLabel || "This Year" };
  presentSegments.forEach((s) => {
    currRow[s.key] = s.value;
  });
  if (unexplainedCurrent && unexplainedCurrent > 0) {
    currRow.unexplained = unexplainedCurrent;
  }

  const rows = [currRow];
  const hasPrev =
    prevLabel &&
    (segments.some((s) => s.previous_value !== null && s.previous_value > 0) ||
      (unexplainedPrev && unexplainedPrev > 0));

  if (hasPrev) {
    const prevRow = { period: prevLabel };
    presentSegments.forEach((s) => {
      prevRow[s.key] = s.previous_value ?? 0;
    });
    if (unexplainedPrev && unexplainedPrev > 0) {
      prevRow.unexplained = unexplainedPrev;
    }
    rows.push(prevRow);
  }
  return rows;
}

export default function BalanceSheetView({ documents = [], onAskAboutSegment }) {
  const readyDocs = useMemo(
    () => documents.filter((d) => d.status === "ready"),
    [documents]
  );

  const [selectedDocId, setSelectedDocId] = useState("");
  const [selectedBasis, setSelectedBasis] = useState("");
  const [selectedFy, setSelectedFy] = useState("");
  const [viewMode, setViewMode] = useState("both"); // both | charts | table

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedSegment, setSelectedSegment] = useState(null);
  const [activeCitation, setActiveCitation] = useState(null);

  useEffect(() => {
    if (readyDocs.length === 0) {
      setSelectedDocId("");
      return;
    }
    const exists = readyDocs.some((d) => d.id === selectedDocId);
    if (!exists) {
      setSelectedDocId(readyDocs[0].id);
      setSelectedBasis("");
      setSelectedFy("");
    }
  }, [readyDocs, selectedDocId]);

  const fetchBalanceSheet = useCallback(async () => {
    if (!selectedDocId) return;
    setLoading(true);
    setError("");
    try {
      const res = await documentService.getBalanceSheet(selectedDocId, {
        basis: selectedBasis,
        fiscalYear: selectedFy,
      });
      setData(res);
      setSelectedSegment(null);
    } catch (err) {
      setError(err.message || "Failed to load balance sheet data.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedDocId, selectedBasis, selectedFy]);

  useEffect(() => {
    fetchBalanceSheet();
  }, [fetchBalanceSheet]);

  function handleDocChange(newId) {
    setSelectedDocId(newId);
    setSelectedBasis("");
    setSelectedFy("");
    setSelectedSegment(null);
    setActiveCitation(null);
  }

  function handleSelectSegment(seg) {
    setSelectedSegment(seg);
    if (seg?.citation) {
      setActiveCitation({
        id: seg.chunk_id || seg.key,
        data: seg.citation,
      });
    } else if (seg && seg.value !== null) {
      setActiveCitation({
        id: seg.chunk_id || seg.key,
        data: {
          document_name: data?.filename,
          section: seg.label,
          page: seg.page,
          basis: data?.selected_basis,
          unit: seg.unit || data?.unit,
          text: "Exact source chunk was not linked for this extracted fact. Click **Reprocess** on this document in Documents to link line items to source chunks.",
          ocr_low_confidence: false,
        },
      });
    }
  }

  function handleAskClick(seg) {
    if (!onAskAboutSegment || !selectedDocId || !seg) return;
    const question =
      seg.change !== null && seg.change !== undefined
        ? `Why did ${seg.label} change?`
        : `What is ${seg.label} composed of in this filing?`;
    onAskAboutSegment(selectedDocId, question);
  }

  const assetSegments = data?.assets || [];
  const fundingSegments = data?.funding || [];
  const allSegments = [...assetSegments, ...fundingSegments];

  const assetChartData = useMemo(() => {
    if (!data) return [];
    return buildChartRows(
      assetSegments,
      data.unexplained_assets,
      null,
      data.selected_fiscal_year ? `FY ${data.selected_fiscal_year}` : "This Year",
      data.previous_fiscal_year ? `FY ${data.previous_fiscal_year}` : null
    );
  }, [data, assetSegments]);

  const fundingChartData = useMemo(() => {
    if (!data) return [];
    return buildChartRows(
      fundingSegments,
      data.unexplained_funding,
      null,
      data.selected_fiscal_year ? `FY ${data.selected_fiscal_year}` : "This Year",
      data.previous_fiscal_year ? `FY ${data.previous_fiscal_year}` : null
    );
  }, [data, fundingSegments]);

  const hasAnyValues = allSegments.some((s) => s.value !== null);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h2 className={styles.title}>
            <BarChart3 size={22} />
            Balance Sheet Explorer
          </h2>
          <p className={styles.subtitle}>
            Visual breakdown of what the company owns and how it is funded, linked directly to filing sources.
          </p>
        </div>

        <div className={styles.viewToggle} role="group" aria-label="View mode">
          <button
            type="button"
            className={`${styles.toggleBtn} ${viewMode === "both" ? styles.toggleBtnActive : ""}`}
            onClick={() => setViewMode("both")}
          >
            Charts &amp; Table
          </button>
          <button
            type="button"
            className={`${styles.toggleBtn} ${viewMode === "charts" ? styles.toggleBtnActive : ""}`}
            onClick={() => setViewMode("charts")}
          >
            Charts
          </button>
          <button
            type="button"
            className={`${styles.toggleBtn} ${viewMode === "table" ? styles.toggleBtnActive : ""}`}
            onClick={() => setViewMode("table")}
          >
            Table
          </button>
        </div>
      </div>

      {readyDocs.length === 0 ? (
        <div className={styles.stateBox}>
          <BarChart3 size={36} />
          <div>
            <strong>No ready filings available</strong>
            <p>Upload and process a financial filing in Documents to explore its balance sheet.</p>
          </div>
        </div>
      ) : (
        <>
          <div className={styles.controls}>
            <div className={`${styles.controlField} ${styles.controlFieldWide}`}>
              <label htmlFor="bs-doc-select" className={styles.controlLabel}>
                Document
              </label>
              <select
                id="bs-doc-select"
                className={styles.select}
                value={selectedDocId}
                onChange={(e) => handleDocChange(e.target.value)}
              >
                {readyDocs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.controlField}>
              <label htmlFor="bs-basis-select" className={styles.controlLabel}>
                Basis
              </label>
              <select
                id="bs-basis-select"
                className={styles.select}
                value={selectedBasis || data?.selected_basis || "consolidated"}
                onChange={(e) => {
                  setSelectedBasis(e.target.value);
                  setSelectedFy("");
                }}
              >
                {(data?.available_bases?.length ? data.available_bases : ["consolidated", "standalone"]).map((b) => (
                  <option key={b} value={b}>
                    {b.charAt(0).toUpperCase() + b.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.controlField}>
              <label htmlFor="bs-fy-select" className={styles.controlLabel}>
                Fiscal Year
              </label>
              <select
                id="bs-fy-select"
                className={styles.select}
                value={selectedFy || data?.selected_fiscal_year || ""}
                onChange={(e) => setSelectedFy(e.target.value)}
                disabled={!data?.available_fiscal_years?.length}
              >
                {data?.available_fiscal_years?.length ? (
                  data.available_fiscal_years.map((fy) => (
                    <option key={fy} value={fy}>
                      FY {fy}
                    </option>
                  ))
                ) : (
                  <option value="">Not found</option>
                )}
              </select>
            </div>
          </div>

          {loading && (
            <div className={styles.stateBox}>
              <RefreshCw size={24} className="spin" />
              <span>Loading balance sheet figures...</span>
            </div>
          )}

          {!loading && error && (
            <div className={`${styles.stateBox} ${styles.errorBox}`}>
              <AlertTriangle size={24} />
              <span>{error}</span>
            </div>
          )}

          {!loading && !error && data && !hasAnyValues && (
            <div className={styles.stateBox}>
              <BarChart3 size={32} />
              <div>
                <strong>No balance sheet line items found</strong>
                <p>
                  This document has no extracted balance sheet figures for the selected basis and fiscal year.
                </p>
              </div>
            </div>
          )}

          {!loading && !error && data && hasAnyValues && (
            <>
              <div className={styles.summaryStrip}>
                <div className={styles.summaryCard}>
                  <span className={styles.summaryLabel}>Reported Total Assets</span>
                  <span className={styles.summaryValue}>
                    {formatNumber(data.reported_total_assets, data.unit)}
                  </span>
                  <span className={styles.summaryMeta}>
                    {data.selected_fiscal_year ? `FY ${data.selected_fiscal_year}` : "Current period"} · {data.selected_basis}
                  </span>
                </div>

                <div className={styles.summaryCard}>
                  <span className={styles.summaryLabel}>Reported Equity &amp; Liabilities</span>
                  <span className={styles.summaryValue}>
                    {formatNumber(data.reported_total_funding, data.unit)}
                  </span>
                  <span className={styles.summaryMeta}>
                    {data.previous_fiscal_year ? `Compared vs FY ${data.previous_fiscal_year}` : "Single period"}
                  </span>
                </div>

                <div className={styles.summaryCard}>
                  <span className={styles.summaryLabel}>Reporting Unit</span>
                  <span className={styles.summaryValue}>{data.unit}</span>
                  <span className={styles.summaryMeta}>Deterministic extraction</span>
                </div>
              </div>

              {selectedSegment && (
                <div className={styles.detailDrawer}>
                  <div className={styles.detailInfo}>
                    <div className={styles.detailTitle}>{selectedSegment.label}</div>
                    <div className={styles.detailMetrics}>
                      <span>
                        <strong>Current:</strong> {formatNumber(selectedSegment.value, selectedSegment.unit || data.unit)}
                      </span>
                      <span>
                        <strong>Previous:</strong> {formatNumber(selectedSegment.previous_value, selectedSegment.unit || data.unit)}
                      </span>
                      <span>
                        <strong>Change:</strong> {formatChange(selectedSegment, selectedSegment.unit || data.unit)}
                      </span>
                      <span>
                        <strong>Page:</strong> {selectedSegment.page ?? "Not found"}
                      </span>
                    </div>
                  </div>
                  <div className={styles.detailActions}>
                    {selectedSegment.citation && (
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        onClick={() =>
                          setActiveCitation({
                            id: selectedSegment.chunk_id || selectedSegment.key,
                            data: selectedSegment.citation,
                          })
                        }
                      >
                        <FileSearch size={15} />
                        Inspect Source
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.btnPrimary}
                      onClick={() => handleAskClick(selectedSegment)}
                    >
                      <MessageSquare size={15} />
                      Ask about this
                    </button>
                  </div>
                </div>
              )}

              {(viewMode === "both" || viewMode === "charts") && (
                <div className={styles.chartsGrid}>
                  {/* WHAT IT OWNS */}
                  <div className={styles.card}>
                    <div className={styles.cardHeader}>
                      <h3 className={styles.cardTitle}>What it owns (Assets)</h3>
                      <span className={styles.cardBadge}>
                        {formatNumber(data.reported_total_assets, data.unit)}
                      </span>
                    </div>

                    {data.assets_exceed_total ? (
                      <div className={styles.warningBanner}>
                        <AlertTriangle size={20} />
                        <div>
                          <strong>Extracted asset parts exceed reported total assets.</strong>
                          <div>
                            Please inspect the table below and verify source chunks before relying on visual proportions.
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className={styles.chartWrap}>
                          <ResponsiveContainer width="100%" height={200}>
                            <BarChart
                              data={assetChartData}
                              layout="vertical"
                              margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
                            >
                              <XAxis type="number" hide />
                              <YAxis
                                type="category"
                                dataKey="period"
                                width={76}
                                tick={{ fontSize: 12, fill: "#475569" }}
                              />
                              <Tooltip
                                formatter={(value) => formatNumber(value, data.unit)}
                              />
                              {assetSegments
                                .filter((s) => s.value !== null && s.value > 0)
                                .map((seg, idx) => (
                                  <Bar
                                    key={seg.key}
                                    dataKey={seg.key}
                                    name={seg.label}
                                    stackId="assets"
                                    fill={ASSET_COLORS[idx % ASSET_COLORS.length]}
                                    onClick={() => handleSelectSegment(seg)}
                                    style={{ cursor: "pointer" }}
                                  />
                                ))}
                              {data.unexplained_assets > 0 && (
                                <Bar
                                  dataKey="unexplained"
                                  name="Unexplained"
                                  stackId="assets"
                                  fill={UNEXPLAINED_COLOR}
                                />
                              )}
                            </BarChart>
                          </ResponsiveContainer>
                        </div>

                        <div className={styles.legendList}>
                          {assetSegments
                            .filter((s) => s.value !== null)
                            .map((seg, idx) => (
                              <button
                                key={seg.key}
                                type="button"
                                className={`${styles.legendPill} ${
                                  selectedSegment?.key === seg.key ? styles.legendPillActive : ""
                                }`}
                                onClick={() => handleSelectSegment(seg)}
                              >
                                <span
                                  className={styles.legendSwatch}
                                  style={{ background: ASSET_COLORS[idx % ASSET_COLORS.length] }}
                                />
                                {seg.label}
                              </button>
                            ))}
                          {data.unexplained_assets > 0 && (
                            <span className={styles.legendPill}>
                              <span
                                className={styles.legendSwatch}
                                style={{ background: UNEXPLAINED_COLOR }}
                              />
                              Unexplained ({formatNumber(data.unexplained_assets, data.unit)})
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* HOW IT IS FUNDED */}
                  <div className={styles.card}>
                    <div className={styles.cardHeader}>
                      <h3 className={styles.cardTitle}>How it is funded (Equity &amp; Liabilities)</h3>
                      <span className={styles.cardBadge}>
                        {formatNumber(data.reported_total_funding, data.unit)}
                      </span>
                    </div>

                    {data.funding_exceed_total ? (
                      <div className={styles.warningBanner}>
                        <AlertTriangle size={20} />
                        <div>
                          <strong>Extracted funding parts exceed reported total equity &amp; liabilities.</strong>
                          <div>
                            Please inspect the table below and verify source chunks before relying on visual proportions.
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className={styles.chartWrap}>
                          <ResponsiveContainer width="100%" height={200}>
                            <BarChart
                              data={fundingChartData}
                              layout="vertical"
                              margin={{ top: 8, right: 16, left: 8, bottom: 8 }}
                            >
                              <XAxis type="number" hide />
                              <YAxis
                                type="category"
                                dataKey="period"
                                width={76}
                                tick={{ fontSize: 12, fill: "#475569" }}
                              />
                              <Tooltip
                                formatter={(value) => formatNumber(value, data.unit)}
                              />
                              {fundingSegments
                                .filter((s) => s.value !== null && s.value > 0)
                                .map((seg, idx) => (
                                  <Bar
                                    key={seg.key}
                                    dataKey={seg.key}
                                    name={seg.label}
                                    stackId="funding"
                                    fill={FUNDING_COLORS[idx % FUNDING_COLORS.length]}
                                    onClick={() => handleSelectSegment(seg)}
                                    style={{ cursor: "pointer" }}
                                  />
                                ))}
                              {data.unexplained_funding > 0 && (
                                <Bar
                                  dataKey="unexplained"
                                  name="Unexplained"
                                  stackId="funding"
                                  fill={UNEXPLAINED_COLOR}
                                />
                              )}
                            </BarChart>
                          </ResponsiveContainer>
                        </div>

                        <div className={styles.legendList}>
                          {fundingSegments
                            .filter((s) => s.value !== null)
                            .map((seg, idx) => (
                              <button
                                key={seg.key}
                                type="button"
                                className={`${styles.legendPill} ${
                                  selectedSegment?.key === seg.key ? styles.legendPillActive : ""
                                }`}
                                onClick={() => handleSelectSegment(seg)}
                              >
                                <span
                                  className={styles.legendSwatch}
                                  style={{ background: FUNDING_COLORS[idx % FUNDING_COLORS.length] }}
                                />
                                {seg.label}
                              </button>
                            ))}
                          {data.unexplained_funding > 0 && (
                            <span className={styles.legendPill}>
                              <span
                                className={styles.legendSwatch}
                                style={{ background: UNEXPLAINED_COLOR }}
                              />
                              Unexplained ({formatNumber(data.unexplained_funding, data.unit)})
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {(viewMode === "both" || viewMode === "table") && (
                <div className={styles.card}>
                  <div className={styles.cardHeader}>
                    <h3 className={styles.cardTitle}>Balance Sheet Line Items</h3>
                    <span className={styles.subtitle}>Click any row to inspect its source or ask in chat</span>
                  </div>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Category</th>
                          <th>Line Item</th>
                          <th>{data.selected_fiscal_year ? `FY ${data.selected_fiscal_year}` : "Current"}</th>
                          <th>{data.previous_fiscal_year ? `FY ${data.previous_fiscal_year}` : "Previous"}</th>
                          <th>YoY Change</th>
                          <th>Page</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allSegments.map((seg) => {
                          const changeClass =
                            seg.change > 0
                              ? styles.positiveChange
                              : seg.change < 0
                              ? styles.negativeChange
                              : "";
                          return (
                            <tr
                              key={seg.key}
                              className={styles.tableRowClickable}
                              onClick={() => handleSelectSegment(seg)}
                            >
                              <td>{seg.category === "assets" ? "What it owns" : "How it is funded"}</td>
                              <td>
                                <strong>{seg.label}</strong>
                              </td>
                              <td className={seg.value === null ? styles.notFoundText : ""}>
                                {formatNumber(seg.value, seg.value !== null ? seg.unit || data.unit : "")}
                              </td>
                              <td className={seg.previous_value === null ? styles.notFoundText : ""}>
                                {formatNumber(
                                  seg.previous_value,
                                  seg.previous_value !== null ? seg.unit || data.unit : ""
                                )}
                              </td>
                              <td className={seg.change === null ? styles.notFoundText : changeClass}>
                                {formatChange(seg, seg.change !== null ? seg.unit || data.unit : "")}
                              </td>
                              <td className={seg.page === null ? styles.notFoundText : ""}>
                                {seg.page ?? "Not found"}
                              </td>
                              <td>
                                <div className={styles.rowActions}>
                                  <button
                                    type="button"
                                    className={styles.rowActionBtn}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSelectSegment(seg);
                                    }}
                                  >
                                    <FileSearch size={13} />
                                    Inspect
                                  </button>
                                  <button
                                    type="button"
                                    className={`${styles.rowActionBtn} ${styles.rowActionBtnPrimary}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAskClick(seg);
                                    }}
                                  >
                                    <MessageSquare size={13} />
                                    Ask
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {data.unexplained_assets > 0 && (
                          <tr>
                            <td>What it owns</td>
                            <td>Unexplained</td>
                            <td>{formatNumber(data.unexplained_assets, data.unit)}</td>
                            <td className={styles.notFoundText}>Not found</td>
                            <td className={styles.notFoundText}>Not found</td>
                            <td className={styles.notFoundText}>Not found</td>
                            <td className={styles.notFoundText}>—</td>
                          </tr>
                        )}
                        {data.unexplained_funding > 0 && (
                          <tr>
                            <td>How it is funded</td>
                            <td>Unexplained</td>
                            <td>{formatNumber(data.unexplained_funding, data.unit)}</td>
                            <td className={styles.notFoundText}>Not found</td>
                            <td className={styles.notFoundText}>Not found</td>
                            <td className={styles.notFoundText}>Not found</td>
                            <td className={styles.notFoundText}>—</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className={styles.noticeFooter}>
                {data.notice || "Not investment advice"} · Always cross-verify extracted figures with cited source chunks
              </div>
            </>
          )}
        </>
      )}

      {activeCitation && (
        <SourceInspector
          citationId={activeCitation.id}
          citation={activeCitation.data}
          onClose={() => setActiveCitation(null)}
        />
      )}
    </div>
  );
}
