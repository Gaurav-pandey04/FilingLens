import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import App from "../App.jsx";
import SourceInspector from "../components/SourceInspector/SourceInspector.jsx";
import FactsInspector from "../components/FactsInspector/FactsInspector.jsx";
import DisclaimerModal from "../components/DisclaimerModal/DisclaimerModal.jsx";
import ConfirmModal from "../components/ConfirmModal/ConfirmModal.jsx";
import OnboardingGuide from "../components/OnboardingGuide/OnboardingGuide.jsx";
import { documentService, workspaceService } from "../services/filingLensService.js";

describe("FilingLens Frontend", () => {
  beforeEach(() => {
    localStorage.setItem("filinglens_disclaimer_accepted_v1", "true");
    localStorage.setItem("filinglens_guide_completed_v1", "true");
    vi.spyOn(workspaceService, "listWorkspaces").mockResolvedValue([
      { id: "ws-1", name: "Default Workspace", is_default: true },
    ]);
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

  it("renders ConfirmModal and requires explicit confirmation before deleting", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmModal
        open={true}
        title="Delete Workspace"
        message="This will delete the workspace."
        targetName="Q4 Analysis"
        confirmLabel="Delete Workspace"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    expect(screen.getByText("Q4 Analysis")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete Workspace" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("renders OnboardingGuide with step navigation and skip option", () => {
    const onNavigateTab = vi.fn();
    const onComplete = vi.fn();
    render(
      <OnboardingGuide
        open={true}
        onNavigateTab={onNavigateTab}
        onComplete={onComplete}
      />
    );
    expect(screen.getByText("Step 1 · Platform Navigation")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(screen.getByText("Step 2 · Isolated Workspaces")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(screen.getByText("Step 3 · Upload Financial Filings")).toBeInTheDocument();
    expect(onNavigateTab).toHaveBeenCalledWith("documents");

    fireEvent.click(screen.getByRole("button", { name: /Skip Tour/i }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
