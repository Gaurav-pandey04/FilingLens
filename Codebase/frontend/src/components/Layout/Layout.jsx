import React, { useEffect, useState } from "react";
import {
  FileText,
  MessageSquare,
  ShieldCheck,
  Calculator,
  BarChart3,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Layers,
  ChevronDown,
  Plus,
  Pencil,
  Trash2,
  Check,
  HelpCircle,
  LogOut,
  User as UserIcon,
  Lock,
} from "lucide-react";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import UserProfileModal from "../UserProfileModal/UserProfileModal";
import styles from "./Layout.module.css";

const NAV_ITEMS = [
  { id: "documents", label: "Documents", icon: FileText },
  { id: "chat", label: "Financial Chatbot", icon: MessageSquare },
  { id: "claims", label: "Claim Checker", icon: ShieldCheck },
  { id: "ratios", label: "Ratio Calculator", icon: Calculator },
  { id: "balance-sheet", label: "Balance Sheet", icon: BarChart3 },
  { id: "notes", label: "Analyst Notes", icon: NotebookPen },
];

export default function Layout({
  activeTab,
  onTabChange,
  workspaces = [],
  activeWorkspaceId = "",
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onOpenGuide,
  user,
  onUserUpdated,
  onSignOut,
  children,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [editingWsId, setEditingWsId] = useState(null);
  const [editingWsName, setEditingWsName] = useState("");
  const [wsToDelete, setWsToDelete] = useState(null);
  const [deletingWs, setDeletingWs] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileModalTab, setProfileModalTab] = useState(null); // null | "profile" | "password"

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || null;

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
      {mobileOpen && (
        <div
          className={styles.mobileBackdrop}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ""} ${mobileOpen ? styles.sidebarMobileOpen : ""
          }`}
      >
        <div className={styles.brandHeader}>
          <div className={styles.brandRow}>
            <div className={styles.brandLogo}>FL</div>
            {showLabels && (
              <div>
                <h1 className={styles.brandTitle}>FilingLens</h1>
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

        {workspaces.length > 0 && (
          <div className={styles.workspaceSection} data-tour="workspace-switcher">
            <button
              type="button"
              onClick={() => {
                if (!showLabels) {
                  setCollapsed(false);
                  setWsOpen(true);
                } else {
                  setWsOpen((prev) => !prev);
                }
              }}
              title={activeWorkspace?.name || "Workspace"}
              className={`${styles.workspaceTrigger} ${!showLabels ? styles.workspaceTriggerCollapsed : ""
                }`}
            >
              <span className={styles.workspaceTriggerLeft}>
                <Layers className={styles.wsIconXs} style={{ color: "var(--brand-emerald)" }} />
                {showLabels && (
                  <span className={styles.workspaceLabel}>
                    {activeWorkspace?.name || "Default Workspace"}
                  </span>
                )}
              </span>
              {showLabels && <ChevronDown className={styles.wsIconXs} />}
            </button>

            {showLabels && wsOpen && (
              <div className={styles.workspaceMenu}>
                <div className={styles.workspaceList}>
                  {workspaces.map((ws) => {
                    const isActive = ws.id === activeWorkspace?.id;
                    if (editingWsId === ws.id) {
                      return (
                        <div key={ws.id} className={styles.wsInlineForm}>
                          <input
                            type="text"
                            value={editingWsName}
                            onChange={(e) => setEditingWsName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && editingWsName.trim()) {
                                onRenameWorkspace?.(ws.id, editingWsName.trim());
                                setEditingWsId(null);
                              }
                              if (e.key === "Escape") setEditingWsId(null);
                            }}
                            autoFocus
                            className={styles.wsInput}
                            aria-label="Rename workspace"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editingWsName.trim()) {
                                onRenameWorkspace?.(ws.id, editingWsName.trim());
                              }
                              setEditingWsId(null);
                            }}
                            className={styles.wsIconBtn}
                            aria-label="Save workspace name"
                          >
                            <Check className={styles.wsIconXs} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingWsId(null)}
                            className={styles.wsIconBtn}
                            aria-label="Cancel workspace rename"
                          >
                            <X className={styles.wsIconXs} />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={ws.id}
                        className={`${styles.workspaceRow} ${isActive ? styles.workspaceRowActive : ""
                          }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectWorkspace?.(ws.id);
                            setWsOpen(false);
                          }}
                          className={`${styles.workspaceSelectBtn} ${isActive ? styles.workspaceSelectBtnActive : ""
                            }`}
                        >
                          <span className={styles.workspaceLabel}>{ws.name}</span>
                        </button>
                        <div className={styles.workspaceRowActions}>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWsId(ws.id);
                              setEditingWsName(ws.name);
                            }}
                            className={styles.wsIconBtn}
                            title="Rename workspace"
                            aria-label={`Rename ${ws.name}`}
                          >
                            <Pencil className={styles.wsIconXs} />
                          </button>
                          {workspaces.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setWsToDelete(ws)}
                              className={`${styles.wsIconBtn} ${styles.wsDeleteBtn}`}
                              title="Delete workspace"
                              aria-label={`Delete ${ws.name}`}
                            >
                              <Trash2 className={styles.wsIconXs} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  className={styles.wsCreateRow}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newWsName.trim()) return;
                    onCreateWorkspace?.(newWsName.trim());
                    setNewWsName("");
                    setWsOpen(false);
                  }}
                >
                  <input
                    type="text"
                    value={newWsName}
                    onChange={(e) => setNewWsName(e.target.value)}
                    placeholder="New workspace..."
                    className={styles.wsInput}
                  />
                  <button type="submit" className={styles.wsAddBtn}>
                    <Plus className={styles.wsIconXs} />
                    Add
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        <nav className={styles.nav} data-tour="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                data-tour={`nav-${item.id}`}
                onClick={() => handleSelectTab(item.id)}
                className={`${styles.navButton} ${!showLabels ? styles.navButtonCollapsed : ""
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

      <div className={styles.mainColumn}>
        <header className={styles.topNavbar}>
          <div className={styles.topNavbarLeft}>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              className={styles.navMenuBtn}
            >
              {mobileOpen ? <X className={styles.navIcon} /> : <Menu className={styles.navIcon} />}
            </button>
            <h2 className={styles.topPageTitle}>
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label || "FilingLens"}
            </h2>
            {activeWorkspace && (
              <span className={styles.topWsPill}>
                <Layers className={styles.wsIconXs} />
                <span>{activeWorkspace.name}</span>
              </span>
            )}
          </div>

          <div className={styles.topNavbarRight}>
            {onOpenGuide && (
              <button
                type="button"
                onClick={onOpenGuide}
                aria-label="Open platform guide"
                title="Platform Guide"
                className={styles.topGuideBtn}
              >
                <HelpCircle className={styles.wsIconXs} />
                <span className={styles.topGuideLabel}>Platform Guide</span>
              </button>
            )}

            {(user || onSignOut) && (
              <div className={styles.navProfileWrapper}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((p) => !p)}
                  aria-label="User profile menu"
                  className={styles.navProfileBtn}
                >
                  {user?.picture ? (
                    <img
                      src={user.picture}
                      alt={user.name || "User"}
                      className={styles.userAvatarImg}
                    />
                  ) : (
                    <span className={styles.userAvatar}>
                      {(user?.name || user?.email || "U").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className={styles.navProfileName}>
                    {user?.name || user?.email || "Account"}
                  </span>
                  <ChevronDown className={styles.wsIconXs} />
                </button>

                {profileOpen && (
                  <div className={styles.navProfilePopover} role="dialog" aria-label="User profile">
                    <div className={styles.profileMeta}>
                      <span className={styles.userName}>
                        {user?.name || user?.email || "Signed-in User"}
                      </span>
                      {user?.email && <span className={styles.userEmail}>{user.email}</span>}
                      {activeWorkspace && (
                        <span className={styles.userEmail}>
                          Workspace: {activeWorkspace.name}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setProfileModalTab("profile");
                      }}
                      className={styles.profileMenuBtn}
                    >
                      <UserIcon className={styles.wsIconXs} />
                      Edit Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setProfileModalTab("password");
                      }}
                      className={styles.profileMenuBtn}
                    >
                      <Lock className={styles.wsIconXs} />
                      {user?.has_password === false ? "Set Password" : "Change Password"}
                    </button>
                    {onSignOut && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onSignOut();
                        }}
                        className={styles.profileSignOutFull}
                      >
                        <LogOut className={styles.wsIconXs} />
                        Sign Out
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className={styles.mainCanvas}>{children}</main>
      </div>

      <ConfirmModal
        open={Boolean(wsToDelete)}
        title="Delete Workspace"
        message="Deleting this workspace permanently removes all documents, embeddings, chat sessions, claim analyses, and analyst notes inside it."
        targetName={wsToDelete?.name || ""}
        confirmLabel="Delete Workspace"
        busy={deletingWs}
        onCancel={() => setWsToDelete(null)}
        onConfirm={async () => {
          if (!wsToDelete) return;
          setDeletingWs(true);
          try {
            await onDeleteWorkspace?.(wsToDelete.id);
            setWsToDelete(null);
            setWsOpen(false);
          } finally {
            setDeletingWs(false);
          }
        }}
      />

      <UserProfileModal
        open={Boolean(profileModalTab)}
        initialTab={profileModalTab || "profile"}
        user={user}
        activeWorkspaceName={activeWorkspace?.name || ""}
        onUserUpdated={onUserUpdated}
        onSignOut={onSignOut}
        onClose={() => setProfileModalTab(null)}
      />
    </div>
  );
}
