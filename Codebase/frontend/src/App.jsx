import React, { useCallback, useEffect, useState } from "react";
import { WORKSPACE_STORAGE_KEY } from "./services/apiClient";
import { documentService, workspaceService } from "./services/filingLensService";
import Layout from "./components/Layout/Layout";
import DisclaimerModal from "./components/DisclaimerModal/DisclaimerModal";
import OnboardingGuide from "./components/OnboardingGuide/OnboardingGuide";
import DocumentsView from "./pages/Documents/DocumentsView";
import ChatbotView from "./pages/Chatbot/ChatbotView";
import ClaimCheckerView from "./pages/ClaimChecker/ClaimCheckerView";
import RatioCalculatorView from "./pages/RatioCalculator/RatioCalculatorView";
import AnalystNotesView from "./pages/AnalystNotes/AnalystNotesView";

const DISCLAIMER_KEY = "filinglens_disclaimer_accepted_v1";
const GUIDE_KEY = "filinglens_guide_completed_v1";

export default function App() {
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(() => {
    try {
      return localStorage.getItem(DISCLAIMER_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [showGuide, setShowGuide] = useState(() => {
    try {
      return localStorage.getItem(GUIDE_KEY) !== "true";
    } catch {
      return false;
    }
  });
  const [activeTab, setActiveTab] = useState("documents");
  const [workspaces, setWorkspaces] = useState([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(() => {
    try {
      return localStorage.getItem(WORKSPACE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [documents, setDocuments] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [latestNote, setLatestNote] = useState(null);

  const selectWorkspace = useCallback((wsId) => {
    setActiveWorkspaceId(wsId);
    setLatestNote(null);
    setDocuments([]);
    try {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, wsId);
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    try {
      const list = await workspaceService.listWorkspaces();
      setWorkspaces(list);
      if (list.length > 0) {
        const stored = (() => {
          try {
            return localStorage.getItem(WORKSPACE_STORAGE_KEY) || "";
          } catch {
            return "";
          }
        })();
        const valid = list.find((w) => w.id === stored) || list[0];
        if (valid && valid.id !== activeWorkspaceId) {
          selectWorkspace(valid.id);
        }
      }
    } catch {
      // fallback silently if backend unavailable yet
    }
  }, [activeWorkspaceId, selectWorkspace]);

  const refreshDocuments = useCallback(async () => {
    try {
      const list = await documentService.listDocuments();
      setDocuments(list);
      setLoadError("");
    } catch (err) {
      setLoadError(err.message || "Unable to reach backend API.");
    }
  }, []);

  useEffect(() => {
    refreshWorkspaces();
  }, []);

  useEffect(() => {
    refreshDocuments();
  }, [activeWorkspaceId, refreshDocuments]);

  useEffect(() => {
    if (!loadError) return undefined;
    const retryTimer = setInterval(() => {
      refreshWorkspaces();
      refreshDocuments();
    }, 3000);
    return () => clearInterval(retryTimer);
  }, [loadError, refreshWorkspaces, refreshDocuments]);

  async function handleCreateWorkspace(name) {
    const created = await workspaceService.createWorkspace({ name });
    setWorkspaces((prev) => [...prev, created]);
    selectWorkspace(created.id);
  }

  async function handleRenameWorkspace(id, name) {
    const updated = await workspaceService.updateWorkspace(id, { name });
    setWorkspaces((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
  }

  async function handleDeleteWorkspace(id) {
    await workspaceService.deleteWorkspace(id);
    const remaining = workspaces.filter((w) => w.id !== id);
    setWorkspaces(remaining);
    if (activeWorkspaceId === id && remaining.length > 0) {
      selectWorkspace(remaining[0].id);
    }
  }

  function handleAcceptDisclaimer() {
    try {
      localStorage.setItem(DISCLAIMER_KEY, "true");
    } catch {
      // ignore storage errors
    }
    setDisclaimerAccepted(true);
  }

  function handleCompleteGuide() {
    try {
      localStorage.setItem(GUIDE_KEY, "true");
    } catch {
      // ignore storage errors
    }
    setShowGuide(false);
  }

  const wsKey = activeWorkspaceId || "default";

  return (
    <>
      {!disclaimerAccepted && <DisclaimerModal onAccept={handleAcceptDisclaimer} />}
      {disclaimerAccepted && showGuide && (
        <OnboardingGuide
          open={showGuide}
          onNavigateTab={setActiveTab}
          onComplete={handleCompleteGuide}
        />
      )}
      <Layout
        activeTab={activeTab}
        onTabChange={setActiveTab}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        onSelectWorkspace={selectWorkspace}
        onCreateWorkspace={handleCreateWorkspace}
        onRenameWorkspace={handleRenameWorkspace}
        onDeleteWorkspace={handleDeleteWorkspace}
        onOpenGuide={() => setShowGuide(true)}
      >
        {activeTab === "documents" && (
          <DocumentsView
            key={`docs-${wsKey}`}
            documents={documents}
            onRefresh={refreshDocuments}
            loadError={loadError}
          />
        )}
        {activeTab === "chat" && <ChatbotView key={`chat-${wsKey}`} documents={documents} />}
        {activeTab === "claims" && (
          <ClaimCheckerView
            key={`claims-${wsKey}`}
            documents={documents}
            onNoteCreated={(note) => {
              setLatestNote(note);
              setActiveTab("notes");
            }}
          />
        )}
        {activeTab === "ratios" && <RatioCalculatorView key={`ratios-${wsKey}`} documents={documents} />}
        {activeTab === "notes" && <AnalystNotesView key={`notes-${wsKey}`} initialNote={latestNote} />}
      </Layout>
    </>
  );
}
