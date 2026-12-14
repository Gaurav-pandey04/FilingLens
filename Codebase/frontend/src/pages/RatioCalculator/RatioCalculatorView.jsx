import React, { useEffect, useState } from "react";
import { Calculator, RotateCcw } from "lucide-react";
import { calculatorService, documentService } from "../../services/filingLensService";
import styles from "./RatioCalculatorView.module.css";

const EMPTY_OVERRIDES = {
  revenue: "",
  previous_revenue: "",
  operating_profit: "",
  net_profit: "",
  opening_equity: "",
  closing_equity: "",
  total_debt: "",
  current_assets: "",
  current_liabilities: "",
  operating_cash_flow: "",
  capex: "",
};

export default function RatioCalculatorView({ documents }) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [documentId, setDocumentId] = useState("");
  const [fiscalYear, setFiscalYear] = useState("");
  const [previousFiscalYear, setPreviousFiscalYear] = useState("");
  const [availableYears, setAvailableYears] = useState([]);
  const [basis, setBasis] = useState("consolidated");
  const [currency, setCurrency] = useState("INR");
  const [targetUnit, setTargetUnit] = useState("INR crore");
  const [overrides, setOverrides] = useState(EMPTY_OVERRIDES);
  const [includeLease, setIncludeLease] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!documentId) {
      setAvailableYears([]);
      setFiscalYear("");
      setPreviousFiscalYear("");
      return;
    }

    const doc = readyDocs.find((d) => d.id === documentId);
    if (doc?.basis) setBasis(doc.basis);
    if (doc?.currency) setCurrency(doc.currency);

    let active = true;
    documentService
      .getDocumentFacts(documentId)
      .then((facts) => {
        if (!active) return;
        const years = [...new Set(facts.map((f) => f.fiscal_year).filter(Boolean))].sort().reverse();
        setAvailableYears(years);
        setFiscalYear(years[0] || "");
        setPreviousFiscalYear(years[1] || "");
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [documentId]);

  async function runCalculation(customOverrides = overrides) {
    setError("");
    setLoading(true);
    try {
      const formattedOverrides = {};
      for (const [k, v] of Object.entries(customOverrides)) {
        if (v !== "" && !Number.isNaN(Number(v))) {
          formattedOverrides[k] = {
            value: Number(v),
            unit: targetUnit,
            basis,
            currency,
            ...(k === "total_debt" ? { includes_lease_liabilities: includeLease } : {}),
          };
        }
      }
      const res = await calculatorService.calculateRatios({
        document_id: documentId || null,
        fiscal_year: fiscalYear || null,
        previous_fiscal_year: previousFiscalYear || null,
        basis,
        currency,
        target_unit: targetUnit,
        overrides: formattedOverrides,
      });
      setResult(res);
      if (res.available_fiscal_years?.length && availableYears.length === 0) {
        setAvailableYears(res.available_fiscal_years);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleCalculate(e) {
    e.preventDefault();
    runCalculation();
  }

  function handleClearOverrides() {
    setOverrides(EMPTY_OVERRIDES);
    if (documentId) {
      runCalculation(EMPTY_OVERRIDES);
    } else {
      setResult(null);
    }
  }

  const resolvedMetrics = result?.resolved_metrics || {};

  return (
    <div className={styles.page}>
      <div>
        <h2 className={styles.title}>Deterministic Ratio Calculator</h2>
        <p className={styles.subtitle}>
          Pure Python calculations from stored FinancialFacts or manual overrides with strict basis/currency checks.
        </p>
      </div>

      <form onSubmit={handleCalculate} className={styles.formCard} data-tour="ratios-form">
        <div className={styles.topGrid}>
          <div>
            <label className={styles.fieldLabel}>Source Document</label>
            <select
              value={documentId}
              onChange={(e) => setDocumentId(e.target.value)}
              className={styles.select}
            >
              <option value="">Manual inputs only</option>
              {readyDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
          </div>

          {availableYears.length > 0 && (
            <>
              <div>
                <label className={styles.fieldLabel}>Current Fiscal Year</label>
                <select
                  value={fiscalYear}
                  onChange={(e) => setFiscalYear(e.target.value)}
                  className={styles.select}
                >
                  {availableYears.map((fy) => (
                    <option key={fy} value={fy}>
                      {fy}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={styles.fieldLabel}>Previous Fiscal Year</label>
                <select
                  value={previousFiscalYear}
                  onChange={(e) => setPreviousFiscalYear(e.target.value)}
                  className={styles.select}
                >
                  <option value="">None</option>
                  {availableYears.map((fy) => (
                    <option key={fy} value={fy}>
                      {fy}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div>
            <label className={styles.fieldLabel}>Basis</label>
            <select
              value={basis}
              onChange={(e) => setBasis(e.target.value)}
              className={styles.select}
            >
              <option value="consolidated">Consolidated</option>
              <option value="standalone">Standalone</option>
            </select>
          </div>

          <div>
            <label className={styles.fieldLabel}>Currency</label>
            <input
              type="text"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              placeholder="Currency (INR)"
              className={styles.input}
            />
          </div>

          <div>
            <label className={styles.fieldLabel}>Target Unit</label>
            <select
              value={targetUnit}
              onChange={(e) => setTargetUnit(e.target.value)}
              className={styles.select}
            >
              <option value="INR crore">INR crore</option>
              <option value="INR lakh">INR lakh</option>
              <option value="INR million">INR million</option>
              <option value="USD million">USD million</option>
            </select>
          </div>
        </div>

        <div className={styles.overridesGrid}>
          {Object.keys(overrides).map((key) => {
            const loadedVal = resolvedMetrics[key];
            return (
              <div key={key}>
                <label className={styles.fieldLabel}>{key.replaceAll("_", " ")}</label>
                <input
                  type="number"
                  step="any"
                  value={overrides[key]}
                  onChange={(e) =>
                    setOverrides((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  placeholder={
                    loadedVal !== undefined
                      ? `Filing: ${loadedVal.toLocaleString()} (${targetUnit})`
                      : "Optional override"
                  }
                  className={styles.input}
                />
              </div>
            );
          })}
        </div>

        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={includeLease}
            onChange={(e) => setIncludeLease(e.target.checked)}
            className={styles.checkbox}
          />
          Total Debt includes lease liabilities
        </label>

        <div className={styles.actionsRow}>
          <button type="submit" disabled={loading} className={styles.submitBtn}>
            <Calculator className={styles.iconSm} />
            {loading ? "Computing..." : "Compute Ratios"}
          </button>
          <button
            type="button"
            onClick={handleClearOverrides}
            disabled={loading}
            className={styles.secondaryBtn}
          >
            <RotateCcw className={styles.iconSm} />
            Clear Overrides
          </button>
        </div>

        {error && <p className={styles.errorText}>{error}</p>}
      </form>

      {result && (
        <>
          {result.selected_fiscal_year && (
            <div className={styles.infoBanner}>
              Computed using filing facts for <strong>{result.selected_fiscal_year}</strong>
              {result.previous_fiscal_year && (
                <>
                  {" "}
                  (compared against <strong>{result.previous_fiscal_year}</strong>)
                </>
              )}
              {" · "}Normalized to <strong>{result.target_unit}</strong> ({result.basis}).
            </div>
          )}

          <div className={styles.resultsGrid}>
            {result.results.map((r) => (
              <div key={r.ratio} className={styles.resultCard}>
                <div className={styles.ratioName}>{r.ratio.replaceAll("_", " ")}</div>
                <div
                  className={`${styles.ratioValue} ${
                    r.value === null ? styles.ratioValueUnavailable : ""
                  }`}
                >
                  {r.display}
                </div>
                <div className={styles.ratioFormula}>{r.formula}</div>
                {r.inputs_used && Object.keys(r.inputs_used).length > 0 && (
                  <div className={styles.inputsUsed}>
                    {Object.entries(r.inputs_used).map(([k, v]) => (
                      <div key={k} className={styles.inputLine}>
                        <span className={styles.inputKey}>{k.replaceAll("_", " ")}</span>
                        <span className={styles.inputVal}>{v}</span>
                      </div>
                    ))}
                  </div>
                )}
                {r.note && <div className={styles.ratioNote}>{r.note}</div>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
