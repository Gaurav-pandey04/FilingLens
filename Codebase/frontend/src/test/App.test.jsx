import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "../App.jsx";
import SourceInspector from "../components/SourceInspector/SourceInspector.jsx";
import FactsInspector from "../components/FactsInspector/FactsInspector.jsx";
import DisclaimerModal from "../components/DisclaimerModal/DisclaimerModal.jsx";
import ConfirmModal from "../components/ConfirmModal/ConfirmModal.jsx";
import OnboardingGuide from "../components/OnboardingGuide/OnboardingGuide.jsx";
import UserProfileModal from "../components/UserProfileModal/UserProfileModal.jsx";
import BalanceSheetView from "../pages/BalanceSheet/BalanceSheetView.jsx";
import LoginView from "../pages/Login/LoginView.jsx";
import { authService, documentService, workspaceService } from "../services/filingLensService.js";

describe("FilingLens Frontend", () => {
  beforeEach(() => {
    localStorage.setItem("filinglens_disclaimer_accepted_v1", "true");
    localStorage.setItem("filinglens_guide_completed_v1", "true");
    vi.spyOn(authService, "me").mockResolvedValue({
      sub: "u-1",
      email: "analyst@firm.com",
      name: "Analyst",
      auth_enabled: true,
    });
    vi.spyOn(workspaceService, "listWorkspaces").mockResolvedValue([
      { id: "ws-1", name: "Default Workspace", is_default: true },
    ]);
    vi.spyOn(documentService, "listDocuments").mockResolvedValue([]);
  });

  it("renders navigation sidebar and compliance notice", () => {
    render(<App initialView="app" />);
    expect(screen.getByRole("heading", { name: "FilingLens" })).toBeInTheDocument();
    expect(screen.queryByText("Verifiable Filing RAG")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Documents" })).toBeInTheDocument();
    expect(screen.getByText("Financial Chatbot")).toBeInTheDocument();
    expect(screen.getByText("Claim Checker")).toBeInTheDocument();
    expect(screen.getByText("Ratio Calculator")).toBeInTheDocument();
    expect(screen.getByText("Balance Sheet")).toBeInTheDocument();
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
    render(<App initialView="app" />);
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

  it("renders LoginView with Email/Password sign-in and sign-up", async () => {
    const onAuthSuccess = vi.fn();
    vi.spyOn(authService, "login").mockResolvedValue({
      access_token: "tok-1",
      user: { sub: "u1", email: "analyst@firm.com", name: "Analyst" },
    });
    vi.spyOn(authService, "register").mockResolvedValue({
      access_token: "tok-2",
      user: { sub: "u2", email: "new@firm.com", name: "New Analyst" },
    });

    render(<LoginView onAuthSuccess={onAuthSuccess} />);

    expect(screen.getByRole("tab", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Create Account" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@firm.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "StrongPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign In with Email/i }));
    await waitFor(() =>
      expect(onAuthSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ access_token: "tok-1" })
      )
    );

    fireEvent.click(screen.getByRole("tab", { name: "Create Account" }));
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "New Analyst" },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "new@firm.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "StrongPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Account with Email/i }));
    await waitFor(() =>
      expect(onAuthSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ access_token: "tok-2" })
      )
    );
  });

  it("shows LandingPage first, then LoginView, then DisclaimerModal after login", async () => {
    localStorage.removeItem("filinglens_disclaimer_accepted_v1");
    localStorage.removeItem("filinglens_guide_completed_v1");
    localStorage.removeItem("filinglens_auth_token_v1");
    vi.spyOn(authService, "register").mockResolvedValue({
      access_token: "tok-3",
      user: { sub: "u3", email: "fresh@firm.com", name: "Fresh User" },
    });

    render(<App />);

    expect(screen.getByText(/Analyze Financial Filings With/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Create Free Account/i }));

    expect(screen.getByRole("button", { name: /Back to home/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Fresh User" },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "fresh@firm.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "StrongPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Account with Email/i }));

    expect(
      await screen.findByText(/FilingLens Disclaimer & Compliance Notice/i)
    ).toBeInTheDocument();
  });

  it("renders UserProfileModal with Edit Profile, Password, and Sign Out", async () => {
    const onUserUpdated = vi.fn();
    const onSignOut = vi.fn();
    vi.spyOn(authService, "updateProfile").mockResolvedValue({
      access_token: "tok-updated",
      user: {
        sub: "u1",
        email: "analyst@firm.com",
        name: "Gaurav Pandey",
        has_password: true,
        auth_provider: "email",
      },
    });

    render(
      <UserProfileModal
        open={true}
        initialTab="profile"
        user={{
          sub: "u1",
          email: "analyst@firm.com",
          name: "Old Name",
          has_password: true,
          auth_provider: "email",
        }}
        activeWorkspaceName="Default Workspace"
        onUserUpdated={onUserUpdated}
        onSignOut={onSignOut}
        onClose={() => {}}
      />
    );

    fireEvent.change(screen.getByLabelText("Display Name"), {
      target: { value: "Gaurav Pandey" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Profile/i }));
    await waitFor(() => expect(onUserUpdated).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("tab", { name: /Password/i }));
    expect(screen.getByLabelText("Current Password")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Sign Out/i }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("renders BalanceSheetView, handles segment inspection, Ask about this, and missing items", async () => {
    vi.spyOn(documentService, "getBalanceSheet").mockResolvedValue({
      document_id: "doc-1",
      filename: "Reliance_FY25.pdf",
      available_bases: ["consolidated"],
      selected_basis: "consolidated",
      available_fiscal_years: ["2025", "2024"],
      selected_fiscal_year: "2025",
      previous_fiscal_year: "2024",
      unit: "INR crore",
      currency: "INR",
      reported_total_assets: 2000,
      reported_total_funding: 2000,
      unexplained_assets: 500,
      unexplained_funding: 200,
      assets_exceed_total: false,
      funding_exceed_total: false,
      assets: [
        {
          key: "trade_receivables",
          label: "Trade Receivables",
          category: "asset",
          value: 1500,
          previous_value: 1200,
          change: 300,
          change_pct: 25,
          unit: "INR crore",
          page: 42,
          chunk_id: "c_42",
          citation: {
            document_name: "Reliance_FY25.pdf",
            section: "Balance Sheet",
            page: 42,
            basis: "consolidated",
            unit: "INR crore",
            text: "| Trade Receivables | 1,500 | 1,200 |",
            ocr_low_confidence: false,
          },
        },
        {
          key: "goodwill",
          label: "Goodwill",
          category: "asset",
          value: null,
          previous_value: null,
          change: null,
          change_pct: null,
          unit: "INR crore",
          page: null,
          chunk_id: null,
          citation: null,
        },
      ],
      funding: [
        {
          key: "total_equity",
          label: "Total Equity",
          category: "funding",
          value: 1800,
          previous_value: 1500,
          change: 300,
          change_pct: 20,
          unit: "INR crore",
          page: 43,
          chunk_id: null,
          citation: null,
        },
      ],
      notice: "Not investment advice",
    });

    const onAsk = vi.fn();
    render(
      <BalanceSheetView
        documents={[{ id: "doc-1", filename: "Reliance_FY25.pdf", status: "ready" }]}
        onAskAboutSegment={onAsk}
      />
    );

    await waitFor(() =>
      expect(screen.getByText("What it owns (Assets)")).toBeInTheDocument()
    );
    expect(screen.getByText("How it is funded (Equity & Liabilities)")).toBeInTheDocument();
    expect(screen.getAllByText("Not found").length).toBeGreaterThan(0);
    expect(screen.getByText(/Not investment advice/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Trade Receivables" }));
    expect(screen.getByText("Source Inspector")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ask about this/i }));
    expect(onAsk).toHaveBeenCalledWith("doc-1", "Why did Trade Receivables change?");
  });

  it("shows warning instead of chart when extracted parts exceed reported total", async () => {
    vi.spyOn(documentService, "getBalanceSheet").mockResolvedValue({
      document_id: "doc-2",
      filename: "Broken_FY25.pdf",
      available_bases: ["consolidated"],
      selected_basis: "consolidated",
      available_fiscal_years: ["2025"],
      selected_fiscal_year: "2025",
      previous_fiscal_year: null,
      unit: "INR crore",
      currency: "INR",
      reported_total_assets: 1000,
      reported_total_funding: 1000,
      unexplained_assets: null,
      unexplained_funding: null,
      assets_exceed_total: true,
      funding_exceed_total: false,
      assets: [
        {
          key: "property_plant_equipment",
          label: "Property, Plant & Equipment",
          category: "asset",
          value: 1200,
          previous_value: null,
          change: null,
          change_pct: null,
          unit: "INR crore",
          page: 10,
          chunk_id: null,
          citation: null,
        },
      ],
      funding: [
        {
          key: "total_equity",
          label: "Total Equity",
          category: "funding",
          value: 800,
          previous_value: null,
          change: null,
          change_pct: null,
          unit: "INR crore",
          page: 11,
          chunk_id: null,
          citation: null,
        },
      ],
      notice: "Not investment advice",
    });

    render(
      <BalanceSheetView
        documents={[{ id: "doc-2", filename: "Broken_FY25.pdf", status: "ready" }]}
      />
    );

    await waitFor(() =>
      expect(
        screen.getByText(/Extracted asset parts exceed reported total assets\./i)
      ).toBeInTheDocument()
    );
  });
});
