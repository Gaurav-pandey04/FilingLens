import React, { useEffect, useState } from "react";
import { User, Lock, LogOut, X, Save, KeyRound } from "lucide-react";
import { authService } from "../../services/filingLensService";
import styles from "./UserProfileModal.module.css";

export default function UserProfileModal({
  open,
  initialTab = "profile", // profile | password
  user,
  activeWorkspaceName = "",
  onUserUpdated,
  onSignOut,
  onClose,
}) {
  const [tab, setTab] = useState(initialTab);
  const [name, setName] = useState(user?.name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setName(user?.name || "");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setMessage("");
    setError("");
  }, [open, initialTab, user?.name]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const hasPassword = user?.has_password !== false;

  async function handleSaveProfile(e) {
    e.preventDefault();
    setMessage("");
    setError("");
    if (!name.trim()) {
      setError("Name cannot be empty.");
      return;
    }
    setSaving(true);
    try {
      const res = await authService.updateProfile({ name: name.trim() });
      onUserUpdated?.(res);
      setMessage("Profile updated successfully.");
    } catch (err) {
      setError(err?.message || "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePassword(e) {
    e.preventDefault();
    setMessage("");
    setError("");
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setSaving(true);
    try {
      await authService.changePassword({
        ...(hasPassword ? { current_password: currentPassword } : {}),
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (!hasPassword && user) {
        onUserUpdated?.({ user: { ...user, has_password: true } });
      }
      setMessage(
        hasPassword
          ? "Password updated successfully."
          : "Password set! You can now sign in with Email & Password too."
      );
    } catch (err) {
      setError(err?.message || "Failed to update password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-profile-modal-title"
      onClick={onClose}
    >
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            {user?.picture ? (
              <img
                src={user.picture}
                alt={user.name || "User"}
                className={styles.avatarImg}
              />
            ) : (
              <span className={styles.avatar}>
                {(user?.name || user?.email || "U").slice(0, 1).toUpperCase()}
              </span>
            )}
            <div>
              <h2 id="user-profile-modal-title" className={styles.title}>
                Account &amp; Profile
              </h2>
              <p className={styles.subtitle}>
                {user?.email || "Manage your FilingLens profile and security"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={styles.closeBtn}
            aria-label="Close profile modal"
          >
            <X className={styles.iconSm} />
          </button>
        </div>

        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "profile"}
            onClick={() => {
              setTab("profile");
              setMessage("");
              setError("");
            }}
            className={`${styles.tabBtn} ${tab === "profile" ? styles.tabBtnActive : ""}`}
          >
            <User className={styles.iconSm} />
            Edit Profile
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "password"}
            onClick={() => {
              setTab("password");
              setMessage("");
              setError("");
            }}
            className={`${styles.tabBtn} ${tab === "password" ? styles.tabBtnActive : ""}`}
          >
            <Lock className={styles.iconSm} />
            Password
          </button>
        </div>

        {tab === "profile" ? (
          <form onSubmit={handleSaveProfile} className={styles.body}>
            <div className={styles.metaBox}>
              <div className={styles.metaRow}>
                <span>Email</span>
                <span className={styles.metaVal}>{user?.email || "—"}</span>
              </div>
              <div className={styles.metaRow}>
                <span>Sign-in Method</span>
                <span className={styles.metaVal}>
                  {user?.auth_provider === "google" ? "Google OAuth" : "Email & Password"}
                </span>
              </div>
              {activeWorkspaceName && (
                <div className={styles.metaRow}>
                  <span>Active Workspace</span>
                  <span className={styles.metaVal}>{activeWorkspaceName}</span>
                </div>
              )}
              {user?.sub && (
                <div className={styles.metaRow}>
                  <span>User ID</span>
                  <span className={styles.metaVal}>{user.sub}</span>
                </div>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="profile-name-input" className={styles.label}>
                Display Name
              </label>
              <input
                id="profile-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className={styles.input}
                required
              />
            </div>

            {error && <p className={styles.errorText}>{error}</p>}
            {message && <p className={styles.successText}>{message}</p>}

            <button type="submit" disabled={saving} className={styles.primaryBtn}>
              <Save className={styles.iconSm} />
              {saving ? "Saving..." : "Save Profile"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSavePassword} className={styles.body}>
            {hasPassword && (
              <div className={styles.fieldGroup}>
                <label htmlFor="current-password-input" className={styles.label}>
                  Current Password
                </label>
                <input
                  id="current-password-input"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className={styles.input}
                  required
                />
              </div>
            )}

            <div className={styles.fieldGroup}>
              <label htmlFor="new-password-input" className={styles.label}>
                New Password
              </label>
              <input
                id="new-password-input"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className={styles.input}
                required
              />
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="confirm-password-input" className={styles.label}>
                Confirm New Password
              </label>
              <input
                id="confirm-password-input"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className={styles.input}
                required
              />
            </div>

            {error && <p className={styles.errorText}>{error}</p>}
            {message && <p className={styles.successText}>{message}</p>}

            <button type="submit" disabled={saving} className={styles.primaryBtn}>
              <KeyRound className={styles.iconSm} />
              {saving
                ? "Updating..."
                : hasPassword
                ? "Change Password"
                : "Set Password"}
            </button>
          </form>
        )}

        <div className={styles.footer}>
          {onSignOut ? (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onSignOut();
              }}
              className={styles.signOutBtn}
            >
              <LogOut className={styles.iconSm} />
              Sign Out
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={onClose} className={styles.closeTextBtn}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
