import React, { useState } from "react";
import { Calculator } from "lucide-react";
import { calculatorService } from "../../services/filingLensService";
import styles from "./RatioCalculatorView.module.css";

export default function RatioCalculatorView({ documents }) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [documentId, setDocumentId] = useState("");
  const [basis, setBasis] = useState("consolidated");
  const [currency, setCurrency] = useState("INR");
  const [targetUnit, setTargetUnit] = useState("INR crore");
  const [overrides, setOverrides] = useState({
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
  });
  const [includeLease, setIncludeLease] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleCalculate(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const formattedOverrides = {};
      for (const [k, v] of Object.entries(overrides)) {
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
        basis,
        currency,
        target_unit: targetUnit,
        overrides: formattedOverrides,
      });
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.page}>
      <div>
        <h2 className={styles.title}>Deterministic Ratio Calculator</h2>
        <p className={styles.subtitle}>
          Pure Python calculations from stored FinancialFacts or manual overrides with strict basis/currency checks.
        </p>
      </div>

      <form onSubmit={handleCalculate} className={styles.formCard}>
        <div className={styles.topGrid}>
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

          <select
            value={basis}
            onChange={(e) => setBasis(e.target.value)}
            className={styles.select}
          >
            <option value="consolidated">Consolidated</option>
            <option value="standalone">Standalone</option>
          </select>

          <input
            type="text"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            placeholder="Currency (INR)"
            className={styles.input}
          />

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

        <div className={styles.overridesGrid}>
          {Object.keys(overrides).map((key) => (
            <div key={key}>
              <label className={styles.fieldLabel}>{key.replaceAll("_", " ")}</label>
              <input
                type="number"
                step="any"
                value={overrides[key]}
                onChange={(e) =>
                  setOverrides((prev) => ({ ...prev, [key]: e.target.value }))
                }
                placeholder="Optional override"
                className={styles.input}
              />
            </div>
          ))}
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

        <button type="submit" disabled={loading} className={styles.submitBtn}>
          <Calculator className={styles.iconSm} />
          {loading ? "Computing..." : "Compute Ratios"}
        </button>

        {error && <p className={styles.errorText}>{error}</p>}
      </form>

      {result && (
        <div className={styles.resultsGrid}>
          {result.results.map((r) => (
            <div key={r.ratio} className={styles.resultCard}>
              <div className={styles.ratioName}>{r.ratio.replaceAll("_", " ")}</div>
              <div className={styles.ratioValue}>{r.display}</div>
              <div className={styles.ratioFormula}>{r.formula}</div>
              {r.note && <div className={styles.ratioNote}>{r.note}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
