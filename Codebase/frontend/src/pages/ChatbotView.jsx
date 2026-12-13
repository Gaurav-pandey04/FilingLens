import React, { useState } from "react";
import { Send, CheckCircle2, AlertTriangle, ShieldAlert } from "lucide-react";
import { api } from "../api/client";
import SourceInspector from "../components/SourceInspector";

export default function ChatbotView({ documents }) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [selectedIds, setSelectedIds] = useState([]);
  const [query, setQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeCitation, setActiveCitation] = useState(null);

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
      const resp = await api.askQuestion({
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
    <div className="flex-1 flex h-screen overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Document Scope Bar */}
        <div className="px-6 py-3.5 bg-[#FFFFFF] border-b border-[#E2E8F0]">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-semibold text-[#0F172A]">Financial Chatbot</h2>
            <span className="text-xs text-[#475569]">
              {selectedIds.length === 0
                ? "Searching all ready documents"
                : `${selectedIds.length} document(s) selected`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {readyDocs.length === 0 ? (
              <span className="text-xs text-[#475569]">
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
                    className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                      selected
                        ? "bg-[#0F766E] text-white border-[#0F766E]"
                        : "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0] hover:text-[#0F172A]"
                    }`}
                  >
                    {doc.filename}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.length === 0 && (
            <div className="max-w-xl mx-auto mt-12 p-6 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] text-center space-y-2">
              <h3 className="text-base font-semibold text-[#0F172A]">
                Ask verifiable questions about your filings
              </h3>
              <p className="text-sm text-[#475569]">
                Every sentence includes a faithfulness check and clickable citation pills that open the Source Inspector.
              </p>
            </div>
          )}

          {messages.map((m, idx) => {
            if (m.role === "user") {
              return (
                <div key={idx} className="flex justify-end">
                  <div className="max-w-2xl px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm">
                    {m.text}
                  </div>
                </div>
              );
            }

            const p = m.payload;
            return (
              <div key={idx} className="flex justify-start">
                <div className="max-w-3xl w-full p-4 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] space-y-3">
                  {p.status === "refused" && (
                    <div className="flex items-start gap-2 text-sm text-[#DC2626]">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{p.reason || "Request refused as out of scope."}</span>
                    </div>
                  )}

                  {p.status === "unsupported" && (
                    <div className="flex items-start gap-2 text-sm text-[#D97706]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{p.reason || "Insufficient evidence in selected documents."}</span>
                    </div>
                  )}

                  {p.status === "answered" && (
                    <div className="space-y-2.5">
                      {p.sentences.map((s, sIdx) => (
                        <div key={sIdx} className="text-sm text-[#0F172A] leading-relaxed flex flex-wrap items-baseline gap-1.5">
                          <span
                            title={s.verified ? "Verified against source chunks" : "Unverified"}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium ${
                              s.verified
                                ? "bg-emerald-50 text-[#059669]"
                                : "bg-amber-50 text-[#D97706]"
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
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
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-medium text-[#0F766E] hover:bg-teal-50"
                              >
                                [{label}]
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#E2E8F0] text-[11px] text-[#475569]">
                    {p.notice || "Not investment advice"}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSend}
          className="p-4 bg-[#FFFFFF] border-t border-[#E2E8F0] flex items-center gap-3"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask about revenue, lease liabilities, accounting policies, or footnotes..."
            className="flex-1 px-4 py-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
          />
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F766E] text-white text-sm font-medium disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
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
