import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App.jsx";
import SourceInspector from "../components/SourceInspector/SourceInspector.jsx";
import FactsInspector from "../components/FactsInspector/FactsInspector.jsx";
import DisclaimerModal from "../components/DisclaimerModal/DisclaimerModal.jsx";
import { documentService } from "../services/filingLensService.js";

describe("FilingLens Frontend", () => {
  beforeEach(() => {
    localStorage.setItem("filinglens_disclaimer_accepted_v1", "true");
    vi.spyOn(documentService, "listDocuments").mockResolvedValue([]);
  });

  it("renders navigation sidebar and compliance notice", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "FilingLens" })).toBeInTheDocument();
    expect(screen.getByText("Documents")).toBeInTheDocument();
    expect(screen.getByText("Financial Chatbot")).toBeInTheDocument();
    expect(screen.getByText("Claim Checker")).toBeInTheDocument();
    expect(screen.getByText("Ratio Calculator")).toBeInTheDocument();
    expect(screen.getByText("Analyst Notes")).toBeInTheDocument();
    expect(screen.getByText("Collapse")).toBeInTheDocument();
  });

  it("requires reading and checking DisclaimerModal before continuing", () => {
    const onAccept = vi.fn();
    render(<DisclaimerModal onAccept={onAccept} />);
    const btn = screen.getByRole("button", { name: /I Understand & Continue/i });
    expect(btn).toBeDisabled();
    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    fireEvent.click(btn);
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("switches to Ratio Calculator tab", () => {
    render(<App />);
    fireEvent.click(screen.getByText("Ratio Calculator"));
    expect(screen.getByText("Deterministic Ratio Calculator")).toBeInTheDocument();
  });

  it("renders SourceInspector with citation metadata and OCR warning", () => {
    render(
      <SourceInspector
        citationId="c_0412"
        citation={{
          section: "Notes 2.20",
          page: 211,
          basis: "consolidated",
          unit: "INR crore",
          text: "Lease liabilities amounted to INR 420 crore.",
          ocr_low_confidence: true,
        }}
        onClose={() => {}}
      />
    );
    expect(screen.getByText("Source Inspector")).toBeInTheDocument();
    expect(screen.getByText("Notes 2.20")).toBeInTheDocument();
    expect(screen.getByText("Page 211")).toBeInTheDocument();
    expect(screen.getByText(/Low OCR confidence flagged/i)).toBeInTheDocument();
    expect(screen.getByText(/Lease liabilities amounted to INR 420 crore/i)).toBeInTheDocument();
  });

  it("renders FactsInspector drawer and filters facts", () => {
    render(
      <FactsInspector
        filename="Reliance_FY25.pdf"
        loading={false}
        facts={[
          {
            id: "1",
            metric_name: "Revenue from operations",
            normalized_metric: "revenue",
            value: 10000,
            basis: "consolidated",
            unit: "INR crore",
            page: 42,
            section: "P&L",
          },
          {
            id: "2",
            metric_name: "Operating Profit",
            normalized_metric: "operating_profit",
            value: 2100,
            basis: "consolidated",
            unit: "INR crore",
            page: 42,
            section: "P&L",
          },
        ]}
        onClose={() => {}}
      />
    );
    expect(screen.getByText("Extracted Financial Facts")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Search revenue, debt/i), {
      target: { value: "operating" },
    });
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Operating Profit (EBIT)")).toBeInTheDocument();
  });
});
