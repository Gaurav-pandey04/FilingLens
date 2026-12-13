import React, { useEffect, useRef, useState } from "react";
import { Send, CheckCircle2, AlertTriangle, ShieldAlert, Sparkles } from "lucide-react";
import { chatService } from "../../services/filingLensService";
import SourceInspector from "../../components/SourceInspector/SourceInspector";
import styles from "./ChatbotView.module.css";

const THINKING_STEPS = [
  "Searching semantic vectors & full-text index...",
  "Expanding parent sections & referenced footnotes...",
  "Drafting grounded answer & verifying citations...",
];

export default function ChatbotView({ documents }) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [selectedIds, setSelectedIds] = useState([]);
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const [activeCitation, setActiveCitation] = useState(null);
  const threadEndRef = useRef(null);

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

  async function handleSend(e) {
    e.preventDefault();
    if (!query.trim() || loading) return;
    const userMsg = { role: "user", text: query.trim() };
    setMessages((prev) => [...prev, userMsg]);
    setQuery("");
    setLoading(true);
    try {
      const resp = await chatService.askQuestion({
        query: userMsg.text,
        document_ids: selectedIds,
      });
      setMessages((prev) => [...prev, { role: "assistant", payload: resp }]);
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

  return (
    <div className={styles.container}>
      <div className={styles.chatPane}>
        <div className={styles.scopeBar}>
          <div className={styles.scopeHeader}>
            <h2 className={styles.heading}>Financial Chatbot</h2>
            <span className={styles.scopeCount}>
              {selectedIds.length === 0
                ? "Searching all ready documents"
                : `${selectedIds.length} document(s) selected`}
            </span>
          </div>
          <div className={styles.docPills}>
            {readyDocs.length === 0 ? (
              <span className={styles.scopeCount}>
                Upload and process a document first to start chatting.
              </span>
            ) : (
              readyDocs.map((doc) => {
                const selected = selectedIds.includes(doc.id);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => toggleDoc(doc.id)}
                    className={`${styles.docPill} ${selected ? styles.docPillActive : ""}`}
                  >
                    {doc.filename}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className={styles.thread}>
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
                            const label = cit
                              ? `${cit.section || cid} · p.${cit.page ?? 1}`
                              : cid;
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
        </div>

        <form onSubmit={handleSend} className={styles.inputForm}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask about revenue, lease liabilities, accounting policies, or footnotes..."
            className={styles.queryInput}
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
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
    </div>
  );
}
