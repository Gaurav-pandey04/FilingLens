import React, { useCallback, useEffect, useState } from "react";
import { setAccessTokenProvider, WORKSPACE_STORAGE_KEY } from "./services/apiClient";
import { authService, documentService, workspaceService } from "./services/filingLensService";
import Layout from "./components/Layout/Layout";
import DisclaimerModal from "./components/DisclaimerModal/DisclaimerModal";
import OnboardingGuide from "./components/OnboardingGuide/OnboardingGuide";
import DocumentsView from "./pages/Documents/DocumentsView";
import ChatbotView from "./pages/Chatbot/ChatbotView";
import ClaimCheckerView from "./pages/ClaimChecker/ClaimCheckerView";
import RatioCalculatorView from "./pages/RatioCalculator/RatioCalculatorView";
import BalanceSheetView from "./pages/BalanceSheet/BalanceSheetView";
import AnalystNotesView from "./pages/AnalystNotes/AnalystNotesView";
import LoginView from "./pages/Login/LoginView";
import LandingView from "./pages/Landing/LandingView";

const DISCLAIMER_KEY = "filinglens_disclaimer_accepted_v1";
const GUIDE_KEY = "filinglens_guide_completed_v1";
const AUTH_TOKEN_KEY = "filinglens_auth_token_v1";
const AUTH_USER_KEY = "filinglens_auth_user_v1";

function AppShell({ user = null, onUserUpdated = null, onSignOut = null }) {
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
  const [initialChatRequest, setInitialChatRequest] = useState(null);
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
        user={user}
        onUserUpdated={onUserUpdated}
        onSignOut={onSignOut}
      >
        {activeTab === "documents" && (
          <DocumentsView
            key={`docs-${wsKey}`}
            documents={documents}
            onRefresh={refreshDocuments}
            loadError={loadError}
          />
        )}
        {activeTab === "chat" && (
          <ChatbotView
            key={`chat-${wsKey}`}
            documents={documents}
            initialChatRequest={initialChatRequest}
            onClearInitialChatRequest={() => setInitialChatRequest(null)}
          />
        )}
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
        {activeTab === "balance-sheet" && (
          <BalanceSheetView
            key={`bs-${wsKey}`}
            documents={documents}
            onAskAboutSegment={(documentId, question) => {
              setInitialChatRequest({ documentId, question, nonce: Date.now() });
              setActiveTab("chat");
            }}
          />
        )}
        {activeTab === "notes" && <AnalystNotesView key={`notes-${wsKey}`} initialNote={latestNote} />}
      </Layout>
    </>
  );
}

export default function App({ initialView = "landing" }) {
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem(AUTH_TOKEN_KEY) || "";
    } catch {
      return "";
    }
  });
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(AUTH_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [view, setView] = useState(() => {
    if (initialView === "app") return "app";
    try {
      return localStorage.getItem(AUTH_TOKEN_KEY) ? "app" : initialView;
    } catch {
      return initialView;
    }
  });
  const [loginMode, setLoginMode] = useState("signIn");

  useEffect(() => {
    if (!token) {
      setAccessTokenProvider(null);
      return;
    }
    setAccessTokenProvider(() => token);
    authService
      .me()
      .then((me) => {
        if (me?.sub) {
          setUser(me);
          try {
            localStorage.setItem(AUTH_USER_KEY, JSON.stringify(me));
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => {
        const msg = (err?.message || "").toLowerCase();
        if (msg.includes("401") || msg.includes("unauthorized") || msg.includes("invalid") || msg.includes("expired") || msg.includes("authentication required")) {
          setToken("");
          setUser(null);
          setAccessTokenProvider(null);
          try {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            localStorage.removeItem(AUTH_USER_KEY);
            localStorage.removeItem(WORKSPACE_STORAGE_KEY);
          } catch {
            // ignore
          }
          setView("landing");
        }
      });
  }, [token]);

  function handleAuthSuccess(res) {
    const newToken = res?.access_token || "";
    const newUser = res?.user || null;
    setToken(newToken);
    setUser(newUser);
    setAccessTokenProvider(() => newToken);
    try {
      localStorage.setItem(AUTH_TOKEN_KEY, newToken);
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(newUser));
      localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch {
      // ignore
    }
    setView("app");
  }

  function handleSignOut() {
    setToken("");
    setUser(null);
    setAccessTokenProvider(null);
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_USER_KEY);
      localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch {
      // ignore
    }
    setView("landing");
  }

  if (view === "landing") {
    return (
      <LandingView
        onSignIn={() => {
          setLoginMode("signIn");
          setView("login");
        }}
        onSignUp={() => {
          setLoginMode("register");
          setView("login");
        }}
      />
    );
  }

  if (view === "login") {
    return (
      <LoginView
        initialMode={loginMode}
        onBack={() => setView("landing")}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  function handleUserUpdated(res) {
    if (res?.access_token) {
      setToken(res.access_token);
      setAccessTokenProvider(() => res.access_token);
      try {
        localStorage.setItem(AUTH_TOKEN_KEY, res.access_token);
      } catch {
        // ignore
      }
    }
    if (res?.user) {
      setUser(res.user);
      try {
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(res.user));
      } catch {
        // ignore
      }
    }
  }

  return (
    <AppShell
      user={user}
      onUserUpdated={handleUserUpdated}
      onSignOut={handleSignOut}
    />
  );
}
