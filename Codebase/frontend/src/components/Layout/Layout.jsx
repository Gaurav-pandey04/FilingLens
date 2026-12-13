import React, { useEffect, useState } from "react";
import {
  FileText,
  MessageSquare,
  ShieldCheck,
  Calculator,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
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
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function handleSelectTab(id) {
    onTabChange(id);
    setMobileOpen(false);
  }

  const showLabels = !collapsed || mobileOpen;

  return (
    <div className={styles.shell}>
      {/* Mobile Top Header */}
      <header className={styles.mobileTopBar}>
        <div className={styles.brandRow}>
          <div className={styles.brandLogo}>FL</div>
          <span className={styles.brandTitle}>FilingLens</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className={styles.mobileMenuBtn}
        >
          {mobileOpen ? <X className={styles.navIcon} /> : <Menu className={styles.navIcon} />}
        </button>
      </header>

      {mobileOpen && (
        <div
          className={styles.mobileBackdrop}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ""} ${
          mobileOpen ? styles.sidebarMobileOpen : ""
        }`}
      >
        <div className={styles.brandHeader}>
          <div className={styles.brandRow}>
            <div className={styles.brandLogo}>FL</div>
            {showLabels && (
              <div>
                <h1 className={styles.brandTitle}>FilingLens</h1>
                <p className={styles.brandSubtitle}>Verifiable Filing RAG</p>
              </div>
            )}
          </div>
          {mobileOpen && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation sidebar"
              className={styles.collapseBtn}
            >
              <X className={styles.navIcon} />
            </button>
          )}
        </div>

        <nav className={styles.nav}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => handleSelectTab(item.id)}
                className={`${styles.navButton} ${
                  !showLabels ? styles.navButtonCollapsed : ""
                } ${active ? styles.navButtonActive : ""}`}
              >
                <Icon className={styles.navIcon} />
                {showLabels && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? "Open navigation sidebar" : "Collapse navigation sidebar"}
            title={collapsed ? "Open sidebar" : "Collapse sidebar"}
            className={styles.collapseToggleBtn}
          >
            {collapsed ? (
              <PanelLeftOpen className={styles.navIcon} />
            ) : (
              <>
                <PanelLeftClose className={styles.navIcon} />
                <span className={styles.collapseLabel}>Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      <main className={styles.mainCanvas}>{children}</main>
    </div>
  );
}
