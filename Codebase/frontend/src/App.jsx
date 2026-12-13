import React, { useCallback, useEffect, useState } from "react";
import { documentService } from "./services/filingLensService";
import Layout from "./components/Layout/Layout";
import DisclaimerModal from "./components/DisclaimerModal/DisclaimerModal";
import DocumentsView from "./pages/Documents/DocumentsView";
import ChatbotView from "./pages/Chatbot/ChatbotView";
import ClaimCheckerView from "./pages/ClaimChecker/ClaimCheckerView";
import RatioCalculatorView from "./pages/RatioCalculator/RatioCalculatorView";
import AnalystNotesView from "./pages/AnalystNotes/AnalystNotesView";

const DISCLAIMER_KEY = "filinglens_disclaimer_accepted_v1";

export default function App() {
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(() => {
    try {
      return localStorage.getItem(DISCLAIMER_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [activeTab, setActiveTab] = useState("documents");
  const [documents, setDocuments] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [latestNote, setLatestNote] = useState(null);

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
    refreshDocuments();
  }, [refreshDocuments]);

  useEffect(() => {
    if (!loadError) return undefined;
    const retryTimer = setInterval(refreshDocuments, 3000);
    return () => clearInterval(retryTimer);
  }, [loadError, refreshDocuments]);

  function handleAcceptDisclaimer() {
    try {
      localStorage.setItem(DISCLAIMER_KEY, "true");
    } catch {
      // ignore storage errors
    }
    setDisclaimerAccepted(true);
  }

  return (
    <>
      {!disclaimerAccepted && <DisclaimerModal onAccept={handleAcceptDisclaimer} />}
      <Layout activeTab={activeTab} onTabChange={setActiveTab}>
        {activeTab === "documents" && (
          <DocumentsView
            documents={documents}
            onRefresh={refreshDocuments}
            loadError={loadError}
          />
        )}
        {activeTab === "chat" && <ChatbotView documents={documents} />}
        {activeTab === "claims" && (
          <ClaimCheckerView
            documents={documents}
            onNoteCreated={(note) => {
              setLatestNote(note);
              setActiveTab("notes");
            }}
          />
        )}
        {activeTab === "ratios" && <RatioCalculatorView documents={documents} />}
        {activeTab === "notes" && <AnalystNotesView initialNote={latestNote} />}
      </Layout>
    </>
  );
}
