import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Send,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Sparkles,
  Plus,
  Trash2,
  MessageSquare,
  Pin,
  Pencil,
  Check,
  X,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { chatService } from "../../services/filingLensService";
import SourceInspector from "../../components/SourceInspector/SourceInspector";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";
import styles from "./ChatbotView.module.css";

const THINKING_STEPS = [
  "Searching semantic vectors & full-text index...",
  "Expanding parent sections & referenced footnotes...",
  "Drafting grounded answer & verifying citations...",
];

export default function ChatbotView({
  documents,
  initialChatRequest = null,
  onClearInitialChatRequest = null,
}) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [sessions, setSessions] = useState([]);
  const [sessionsCollapsed, setSessionsCollapsed] = useState(false);
  const [activeChat, setActiveChat] = useState(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [docSearch, setDocSearch] = useState("");
  const [editingChatId, setEditingChatId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const [activeCitation, setActiveCitation] = useState(null);
  const [error, setError] = useState("");
  const threadEndRef = useRef(null);

  const loadSessions = useCallback(async () => {
    try {
      const list = await chatService.listChatSessions();
      setSessions(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  const openSession = useCallback(async (chatId) => {
    setError("");
    try {
      const detail = await chatService.getChatSession(chatId);
      setActiveChat(detail);
      setCreatingNew(false);
      const mapped = (detail.messages || []).map((m) => {
        if (m.role === "user") {
          return { role: "user", text: m.content };
        }
        return {
          role: "assistant",
          payload: m.response_json || {
            status: "answered",
            sentences: [{ text: m.content, chunk_ids: [], verified: true }],
            citations: {},
            notice: "Not investment advice",
          },
        };
      });
      setMessages(mapped);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    if (initialChatRequest?.documentId) {
      let cancelled = false;
      (async () => {
        try {
          const created = await chatService.createChatSession({
            document_ids: [initialChatRequest.documentId],
          });
          if (cancelled) return;
          setCreatingNew(false);
          await loadSessions();
          await openSession(created.id);
          if (initialChatRequest.question) {
            setQuery(initialChatRequest.question);
          }
        } catch (err) {
          if (!cancelled) setError(err.message);
        } finally {
          if (!cancelled && onClearInitialChatRequest) {
            onClearInitialChatRequest();
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }
    loadSessions().then((list) => {
      if (list.length > 0) {
        openSession(list[0].id);
      } else {
        setCreatingNew(true);
      }
    });
    return undefined;
  }, [initialChatRequest, loadSessions, onClearInitialChatRequest, openSession]);

  useEffect(() => {
    if (!loading) {
      setThinkingIdx(0);
      return undefined;
    }
    const timer = setInterval(() => {
      setThinkingIdx((prev) => (prev + 1) % THINKING_STEPS.length);
    }, 1800);
    return () => clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  function toggleDoc(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCreateChat(e) {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setError("");
    try {
      const created = await chatService.createChatSession({
        document_ids: selectedIds,
      });
      setSelectedIds([]);
      setDocSearch("");
      setCreatingNew(false);
      await loadSessions();
      await openSession(created.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleTogglePin(e, session) {
    e.stopPropagation();
    try {
      const updated = await chatService.updateChatSession(session.id, {
        is_pinned: !session.is_pinned,
      });
      if (activeChat?.id === session.id) {
        setActiveChat((prev) => (prev ? { ...prev, is_pinned: updated.is_pinned } : prev));
      }
      await loadSessions();
    } catch (err) {
      setError(err.message);
    }
  }

  function startRename(e, session) {
    e.stopPropagation();
    setEditingChatId(session.id);
    setEditingTitle(session.title);
  }

  async function saveRename(e, chatId) {
    e?.stopPropagation();
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingChatId(null);
      return;
    }
    try {
      const updated = await chatService.updateChatSession(chatId, { title: trimmed });
      if (activeChat?.id === chatId) {
        setActiveChat((prev) => (prev ? { ...prev, title: updated.title } : prev));
      }
      setEditingChatId(null);
      await loadSessions();
    } catch (err) {
      setError(err.message);
    }
  }

  const [chatToDelete, setChatToDelete] = useState(null);
  const [deletingChat, setDeletingChat] = useState(false);

  async function confirmDeleteChat() {
    if (!chatToDelete) return;
    setDeletingChat(true);
    try {
      await chatService.deleteChatSession(chatToDelete.id);
      const list = await loadSessions();
      if (activeChat?.id === chatToDelete.id) {
        setActiveChat(null);
        setMessages([]);
        if (list.length > 0) {
          openSession(list[0].id);
        } else {
          setCreatingNew(true);
        }
      }
      setChatToDelete(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingChat(false);
    }
  }

  async function handleSend(e) {
    e.preventDefault();
    if (!query.trim() || loading || !activeChat) return;
    const userMsg = { role: "user", text: query.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setQuery("");
    setLoading(true);
    try {
      const resp = await chatService.askQuestion({
        query: userMsg.text,
        chat_id: activeChat.id,
      });
      setMessages((prev) => [...prev, { role: "assistant", payload: resp }]);
      const list = await loadSessions();
      const updatedSelf = list.find((s) => s.id === activeChat.id);
      if (updatedSelf) {
        setActiveChat((prev) => (prev ? { ...prev, title: updatedSelf.title } : prev));
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          payload: {
            status: "unsupported",
            sentences: [],
            citations: {},
            notice: "Not investment advice",
            reason: err.message,
          },
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  const docNameById = Object.fromEntries(documents.map((d) => [d.id, d.filename]));
  const docQuery = docSearch.trim().toLowerCase();
  const filteredReadyDocs = readyDocs.filter((d) => {
    if (!docQuery) return true;
    return (
      (d.filename || "").toLowerCase().includes(docQuery) ||
      (d.company || "").toLowerCase().includes(docQuery) ||
      (d.fiscal_year || "").toLowerCase().includes(docQuery)
    );
  });

  return (
    <div className={styles.container}>
      {!sessionsCollapsed && (
        <div
          className={styles.sessionsBackdrop}
          onClick={() => setSessionsCollapsed(true)}
          aria-hidden="true"
        />
      )}

      <aside
        data-tour="chat-sessions"
        className={`${styles.sessionsPane} ${
          sessionsCollapsed ? styles.sessionsPaneCollapsed : ""
        }`}
      >
        <div className={styles.sessionsHeader}>
          <h3 className={styles.sessionsTitle}>Chat Sessions</h3>
          <button
            type="button"
            onClick={() => {
              setCreatingNew(true);
              setSelectedIds([]);
              setDocSearch("");
              setError("");
            }}
            className={styles.newChatBtn}
          >
            <Plus className={styles.icon2xs} />
            New
          </button>
        </div>

        <div className={styles.sessionsList}>
          {sessions.length === 0 ? (
            <p className={styles.scopeCount} style={{ padding: "0.5rem" }}>
              No saved chats yet. Click New and select documents to begin.
            </p>
          ) : (
            sessions.map((s) => {
              const isActive = !creatingNew && activeChat?.id === s.id;
              const isEditing = editingChatId === s.id;
              return (
                <div
                  key={s.id}
                  onClick={() => !isEditing && openSession(s.id)}
                  className={`${styles.sessionItem} ${isActive ? styles.sessionItemActive : ""}`}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !isEditing) openSession(s.id);
                  }}
                >
                  {isEditing ? (
                    <div className={styles.renameRow} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveRename(e, s.id);
                          if (e.key === "Escape") setEditingChatId(null);
                        }}
                        autoFocus
                        className={styles.renameInput}
                      />
                      <button
                        type="button"
                        aria-label="Save chat title"
                        onClick={(e) => saveRename(e, s.id)}
                        className={styles.sessionActionBtn}
                      >
                        <Check className={styles.icon2xs} />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel rename"
                        onClick={() => setEditingChatId(null)}
                        className={styles.sessionActionBtn}
                      >
                        <X className={styles.icon2xs} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className={styles.sessionInfo}>
                        <div className={styles.sessionNameRow}>
                          {s.is_pinned && <Pin className={`${styles.icon2xs} ${styles.pinBadge}`} />}
                          <div className={styles.sessionName}>{s.title}</div>
                        </div>
                        <div className={styles.sessionMeta}>
                          {(s.document_ids || []).length} doc(s) · {s.id.slice(0, 8)}
                        </div>
                      </div>
                      <div className={styles.sessionActions}>
                        <button
                          type="button"
                          aria-label={s.is_pinned ? `Unpin ${s.title}` : `Pin ${s.title}`}
                          title={s.is_pinned ? "Unpin chat" : "Pin chat"}
                          onClick={(e) => handleTogglePin(e, s)}
                          className={`${styles.sessionActionBtn} ${
                            s.is_pinned ? styles.sessionActionPinned : ""
                          }`}
                        >
                          <Pin className={styles.icon2xs} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Rename ${s.title}`}
                          title="Rename chat"
                          onClick={(e) => startRename(e, s)}
                          className={styles.sessionActionBtn}
                        >
                          <Pencil className={styles.icon2xs} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete chat ${s.title}`}
                          title="Delete chat"
                          onClick={(e) => {
                            e.stopPropagation();
                            setChatToDelete(s);
                          }}
                          className={styles.sessionDeleteBtn}
                        >
                          <Trash2 className={styles.icon2xs} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className={styles.sessionsFooter}>
          <button
            type="button"
            onClick={() => setSessionsCollapsed(true)}
            aria-label="Collapse chat sessions"
            title="Collapse chat sessions"
            className={styles.sessionsCollapseBtn}
          >
            <PanelLeftClose className={styles.icon2xs} />
            <span>Collapse</span>
          </button>
        </div>
      </aside>

      <div className={styles.chatPane}>
        <div className={styles.scopeBar}>
          <div className={styles.scopeHeader}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              {sessionsCollapsed && (
                <button
                  type="button"
                  onClick={() => setSessionsCollapsed(false)}
                  aria-label="Expand chat sessions"
                  title="Show chat sessions"
                  className={styles.iconToggleBtn}
                >
                  <PanelLeftOpen className={styles.iconSm} />
                </button>
              )}
              <h2 className={styles.heading}>
                {creatingNew
                  ? "Start New Chat Session"
                  : activeChat
                  ? activeChat.title
                  : "Financial Chatbot"}
              </h2>
            </div>
            {activeChat && !creatingNew && (
              <span className={styles.scopeCount}>
                Chat ID: {activeChat.id.slice(0, 8)} · {(activeChat.document_ids || []).length} document(s) bound
              </span>
            )}
          </div>
          {!creatingNew && activeChat && (
            <div className={styles.docPills}>
              {(activeChat.document_ids || []).map((did) => (
                <span key={did} className={`${styles.docPill} ${styles.docPillActive}`}>
                  {docNameById[did] || did.slice(0, 8)}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className={styles.thread}>
          {creatingNew || !activeChat ? (
            <form onSubmit={handleCreateChat} className={styles.newChatSetup}>
              <div>
                <h3 className={styles.emptyTitle}>Select Documents for This Chat</h3>
                <p className={styles.emptyDesc} style={{ margin: "0.25rem 0 0" }}>
                  Your chat will automatically take its name from your first question, and you can rename or pin it anytime from the sidebar.
                </p>
              </div>

              <div className={styles.docSearchWrap}>
                <Search className={styles.docSearchIcon} />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Search documents by filename, company, or fiscal year..."
                  className={styles.docSearchInput}
                />
                {docSearch && (
                  <button
                    type="button"
                    aria-label="Clear document search"
                    onClick={() => setDocSearch("")}
                    className={styles.docClearBtn}
                  >
                    <X className={styles.icon2xs} />
                  </button>
                )}
              </div>

              <div className={styles.docPickerList}>
                {readyDocs.length === 0 ? (
                  <span className={styles.scopeCount}>
                    No ready documents found. Upload and process a document in Documents first.
                  </span>
                ) : filteredReadyDocs.length === 0 ? (
                  <span className={styles.scopeCount}>
                    No documents match "{docSearch}".
                  </span>
                ) : (
                  filteredReadyDocs.map((doc) => {
                    const selected = selectedIds.includes(doc.id);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => toggleDoc(doc.id)}
                        className={`${styles.docOption} ${selected ? styles.docOptionSelected : ""}`}
                      >
                        <div className={styles.docOptionInfo}>
                          <div className={styles.docOptionName}>{doc.filename}</div>
                          <div className={styles.docOptionMeta}>
                            {doc.file_type.toUpperCase()}
                            {doc.company ? ` · ${doc.company}` : ""}
                            {doc.fiscal_year ? ` · ${doc.fiscal_year}` : ""}
                            {` · ${doc.basis}`}
                          </div>
                        </div>
                        <span className={styles.docOptionCheck}>
                          <Check className={styles.icon2xs} />
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {error && <div className={styles.refusedNotice}>{error}</div>}

              <button
                type="submit"
                disabled={selectedIds.length === 0}
                className={styles.startChatBtn}
              >
                <MessageSquare className={styles.iconSm} />
                Start Chat ({selectedIds.length} selected)
              </button>
            </form>
          ) : (
            <>
              {messages.length === 0 && (
                <div className={styles.emptyState}>
                  <h3 className={styles.emptyTitle}>Ask verifiable questions about your filings</h3>
                  <p className={styles.emptyDesc}>
                    Every sentence includes a faithfulness check and clickable citation pills that open the Source Inspector.
                  </p>
                </div>
              )}

              {messages.map((m, idx) => {
                if (m.role === "user") {
                  return (
                    <div key={idx} className={styles.userRow}>
                      <div className={styles.userBubble}>{m.text}</div>
                    </div>
                  );
                }

                const p = m.payload;
                return (
                  <div key={idx} className={styles.botRow}>
                    <div className={styles.botCard}>
                      {p.status === "refused" && (
                        <div className={styles.refusedNotice}>
                          <ShieldAlert className={styles.iconSm} />
                          <span>{p.reason || "Request refused as out of scope."}</span>
                        </div>
                      )}

                      {p.status === "unsupported" && (
                        <div className={styles.unsupportedNotice}>
                          <AlertTriangle className={styles.iconSm} />
                          <span>{p.reason || "Insufficient evidence in selected documents."}</span>
                        </div>
                      )}

                      {p.status === "answered" && (
                        <div className={styles.sentences}>
                          {p.sentences.map((s, sIdx) => (
                            <div key={sIdx} className={styles.sentenceLine}>
                              <span
                                title={s.verified ? "Verified against source chunks" : "Unverified"}
                                className={s.verified ? styles.verifiedBadge : styles.unverifiedBadge}
                              >
                                <CheckCircle2 className={styles.icon2xs} />
                                {s.verified ? "Verified" : "Unverified"}
                              </span>
                              <span>{s.text}</span>
                              {s.chunk_ids.map((cid) => {
                                const cit = p.citations?.[cid];
                                const label = cit?.document_name || cid;
                                return (
                                  <button
                                    key={cid}
                                    type="button"
                                    onClick={() => cit && setActiveCitation({ id: cid, data: cit })}
                                    className={styles.citationPill}
                                  >
                                    [{label}]
                                  </button>
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className={styles.noticeFooter}>
                        AI-generated response · Always cross-verify with cited source chunks · {p.notice || "Not investment advice"}
                      </div>
                    </div>
                  </div>
                );
              })}

              {loading && (
                <div className={styles.botRow}>
                  <div className={styles.thinkingCard} aria-live="polite">
                    <div className={styles.thinkingHeader}>
                      <Sparkles className={styles.iconSm} />
                      <span>Working on your query</span>
                      <span className={styles.dots}>
                        <span className={styles.dot} />
                        <span className={styles.dot} />
                        <span className={styles.dot} />
                      </span>
                    </div>
                    <div className={styles.shimmerTrack}>
                      <div className={styles.shimmerBar} />
                    </div>
                    <p className={styles.thinkingStep}>{THINKING_STEPS[thinkingIdx]}</p>
                  </div>
                </div>
              )}

              <div ref={threadEndRef} />
            </>
          )}
        </div>

        <form onSubmit={handleSend} className={styles.inputForm}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={creatingNew || !activeChat}
            placeholder={
              creatingNew || !activeChat
                ? "Select documents and click Start Chat first..."
                : "Ask about revenue, lease liabilities, accounting policies, or footnotes..."
            }
            className={styles.queryInput}
          />
          <button
            type="submit"
            disabled={loading || !query.trim() || creatingNew || !activeChat}
            className={styles.sendBtn}
          >
            <Send className={styles.iconSm} />
            {loading ? "Analyzing..." : "Ask"}
          </button>
        </form>
      </div>

      {activeCitation && (
        <SourceInspector
          citationId={activeCitation.id}
          citation={activeCitation.data}
          onClose={() => setActiveCitation(null)}
        />
      )}

      <ConfirmModal
        open={Boolean(chatToDelete)}
        title="Delete Chat Session"
        message="Deleting this chat session permanently removes its conversation history and summary."
        targetName={chatToDelete?.title || ""}
        confirmLabel="Delete Chat"
        busy={deletingChat}
        onCancel={() => setChatToDelete(null)}
        onConfirm={confirmDeleteChat}
      />
    </div>
  );
}
