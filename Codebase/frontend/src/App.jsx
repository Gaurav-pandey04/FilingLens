import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import Layout from "./components/Layout";
import DocumentsView from "./pages/DocumentsView";
import ChatbotView from "./pages/ChatbotView";
import ClaimCheckerView from "./pages/ClaimCheckerView";
import RatioCalculatorView from "./pages/RatioCalculatorView";
import AnalystNotesView from "./pages/AnalystNotesView";

export default function App() {
  const [activeTab, setActiveTab] = useState("documents");
  const [documents, setDocuments] = useState([]);
  const [latestNote, setLatestNote] = useState(null);

  const refreshDocuments = useCallback(async () => {
    try {
      const list = await api.listDocuments();
      setDocuments(list);
    } catch {
      // Backend may be offline during isolated frontend preview
    }
  }, []);

  useEffect(() => {
    refreshDocuments();
  }, [refreshDocuments]);

  return (
    <Layout activeTab={activeTab} onTabChange={setActiveTab}>
      {activeTab === "documents" && (
        <DocumentsView documents={documents} onRefresh={refreshDocuments} />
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
  );
}
