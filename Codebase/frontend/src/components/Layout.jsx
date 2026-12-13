import React from "react";
import {
  FileText,
  MessageSquare,
  ShieldCheck,
  Calculator,
  NotebookPen,
} from "lucide-react";

const NAV_ITEMS = [
  { id: "documents", label: "Documents", icon: FileText },
  { id: "chat", label: "Financial Chatbot", icon: MessageSquare },
  { id: "claims", label: "Claim Checker", icon: ShieldCheck },
  { id: "ratios", label: "Ratio Calculator", icon: Calculator },
  { id: "notes", label: "Analyst Notes", icon: NotebookPen },
];

export default function Layout({ activeTab, onTabChange, children }) {
  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* 30% Secondary Structure Sidebar */}
      <aside className="w-64 shrink-0 bg-[#F1F5F9] border-r border-[#E2E8F0] flex flex-col">
        <div className="px-5 py-5 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0F766E] text-white flex items-center justify-center font-bold text-sm">
              FL
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-[#0F172A]">
                FilingLens
              </h1>
              <p className="text-xs text-[#475569]">Verifiable Filing RAG</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#0F766E] text-white shadow-sm"
                    : "text-[#475569] hover:bg-white hover:text-[#0F172A]"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2E8F0] text-xs text-[#475569]">
          <p className="font-medium text-[#0F172A]">Compliance Notice</p>
          <p className="mt-1">Not investment advice. All outputs cite source chunks.</p>
        </div>
      </aside>

      {/* 60% Primary Canvas */}
      <main className="flex-1 min-w-0 flex flex-col bg-[#F8FAFC]">
        {children}
      </main>
    </div>
  );
}
