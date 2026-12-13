import React from "react";
import {
  FileText,
  MessageSquare,
  ShieldCheck,
  Calculator,
  NotebookPen,
} from "lucide-react";
import styles from "./Layout.module.css";

const NAV_ITEMS = [
  { id: "documents", label: "Documents", icon: FileText },
  { id: "chat", label: "Financial Chatbot", icon: MessageSquare },
  { id: "claims", label: "Claim Checker", icon: ShieldCheck },
  { id: "ratios", label: "Ratio Calculator", icon: Calculator },
  { id: "notes", label: "Analyst Notes", icon: NotebookPen },
];

export default function Layout({ activeTab, onTabChange, children }) {
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brandHeader}>
          <div className={styles.brandRow}>
            <div className={styles.brandLogo}>FL</div>
            <div>
              <h1 className={styles.brandTitle}>FilingLens</h1>
              <p className={styles.brandSubtitle}>Verifiable Filing RAG</p>
            </div>
          </div>
        </div>

        <nav className={styles.nav}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`${styles.navButton} ${active ? styles.navButtonActive : ""}`}
              >
                <Icon className={styles.navIcon} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <p className={styles.footerHeading}>AI & Compliance Notice</p>
          <p className={styles.footerText}>
            AI-generated content. Always cross-verify numbers and claims against original source filings. Not investment advice.
          </p>
        </div>
      </aside>

      <main className={styles.mainCanvas}>{children}</main>
    </div>
  );
}
