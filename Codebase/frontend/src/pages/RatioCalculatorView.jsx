import React, { useState } from "react";
import { Calculator } from "lucide-react";
import { api } from "../api/client";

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
      const res = await api.calculateRatios({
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
    <div className="p-6 max-w-6xl mx-auto w-full space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#0F172A]">Deterministic Ratio Calculator</h2>
        <p className="text-sm text-[#475569]">
          Pure Python calculations from stored FinancialFacts or manual overrides with strict basis/currency checks.
        </p>
      </div>

      <form onSubmit={handleCalculate} className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <select
            value={documentId}
            onChange={(e) => setDocumentId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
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
            className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
          >
            <option value="consolidated">Consolidated</option>
            <option value="standalone">Standalone</option>
          </select>

          <input
            type="text"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            placeholder="Currency (INR)"
            className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
          />

          <select
            value={targetUnit}
            onChange={(e) => setTargetUnit(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
          >
            <option value="INR crore">INR crore</option>
            <option value="INR lakh">INR lakh</option>
            <option value="INR million">INR million</option>
            <option value="USD million">USD million</option>
          </select>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Object.keys(overrides).map((key) => (
            <div key={key}>
              <label className="block text-[11px] font-medium text-[#475569] mb-1 capitalize">
                {key.replaceAll("_", " ")}
              </label>
              <input
                type="number"
                step="any"
                value={overrides[key]}
                onChange={(e) =>
                  setOverrides((prev) => ({ ...prev, [key]: e.target.value }))
                }
                placeholder="Optional override"
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
              />
            </div>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#475569]">
          <input
            type="checkbox"
            checked={includeLease}
            onChange={(e) => setIncludeLease(e.target.checked)}
            className="accent-[#0F766E]"
          />
          Total Debt includes lease liabilities
        </label>

        <div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium"
          >
            <Calculator className="w-4 h-4" />
            {loading ? "Computing..." : "Compute Ratios"}
          </button>
        </div>

        {error && <p className="text-sm text-[#DC2626]">{error}</p>}
      </form>

      {result && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {result.results.map((r) => (
            <div key={r.ratio} className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-xl p-4 space-y-1.5">
              <div className="text-xs font-medium uppercase tracking-wider text-[#475569]">
                {r.ratio.replaceAll("_", " ")}
              </div>
              <div className="text-2xl font-semibold text-[#0F172A]">{r.display}</div>
              <div className="text-xs font-mono text-[#475569]">{r.formula}</div>
              {r.note && <div className="text-xs text-[#D97706]">{r.note}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
