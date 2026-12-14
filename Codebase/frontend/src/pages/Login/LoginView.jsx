import React, { useEffect, useRef, useState } from "react";
import { Mail, Lock, User, ArrowRight, ArrowLeft, ShieldCheck } from "lucide-react";
import { authService } from "../../services/filingLensService";
import styles from "./LoginView.module.css";

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();

export default function LoginView({
  initialMode = "signIn",
  onAuthSuccess,
  onBack,
}) {
  const [mode, setMode] = useState(initialMode); // signIn | register
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const googleBtnRef = useRef(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return undefined;

    let cancelled = false;

    async function handleCredentialResponse(response) {
      if (!response?.credential) return;
      setError("");
      setSubmitting(true);
      try {
        const res = await authService.googleLogin({ credential: response.credential });
        onAuthSuccess?.(res);
      } catch (err) {
        setError(err?.message || "Google sign-in failed.");
      } finally {
        setSubmitting(false);
      }
    }

    function initGoogleButton() {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleCredentialResponse,
      });
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        shape: "rectangular",
        text: mode === "register" ? "signup_with" : "continue_with",
        width: googleBtnRef.current.offsetWidth || 360,
      });
      setGsiReady(true);
    }

    if (window.google?.accounts?.id) {
      initGoogleButton();
      return () => {
        cancelled = true;
      };
    }

    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", initGoogleButton);
      return () => {
        cancelled = true;
        existing.removeEventListener("load", initGoogleButton);
      };
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initGoogleButton;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [mode, onAuthSuccess]);

  async function handleEmailSubmit(e) {
    e.preventDefault();
    setError("");

    if (mode === "register" && !name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res =
        mode === "register"
          ? await authService.register({
              name: name.trim(),
              email: email.trim(),
              password,
            })
          : await authService.login({
              email: email.trim(),
              password,
            });
      onAuthSuccess?.(res);
    } catch (err) {
      setError(err?.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        {onBack && (
          <button type="button" onClick={onBack} className={styles.backBtn}>
            <ArrowLeft className={styles.iconSm} />
            Back to home
          </button>
        )}
        <div className={styles.brandHeader}>
          <div className={styles.brandLogo}>FL</div>
          <div>
            <h1 className={styles.brandTitle}>FilingLens</h1>
            <p className={styles.brandSubtitle}>
              Financial Document Analysis Platform
            </p>
          </div>
        </div>

        <div className={styles.segmented} role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signIn"}
            onClick={() => {
              setMode("signIn");
              setError("");
            }}
            className={`${styles.segmentBtn} ${
              mode === "signIn" ? styles.segmentBtnActive : ""
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => {
              setMode("register");
              setError("");
            }}
            className={`${styles.segmentBtn} ${
              mode === "register" ? styles.segmentBtnActive : ""
            }`}
          >
            Create Account
          </button>
        </div>

        {GOOGLE_CLIENT_ID ? (
          <div
            ref={googleBtnRef}
            style={{ width: "100%", minHeight: "40px", display: "flex", justifyContent: "center" }}
            aria-label="Google Sign-In"
          />
        ) : null}

        {(!GOOGLE_CLIENT_ID || !gsiReady) && (
          <button
            type="button"
            disabled={submitting}
            onClick={() =>
              setError(
                GOOGLE_CLIENT_ID
                  ? "Google Sign-In is still loading. Please try again in a moment."
                  : "Set VITE_GOOGLE_CLIENT_ID in frontend/.env to enable Google Sign-In."
              )
            }
            className={styles.googleBtn}
          >
            <span>
              {mode === "register" ? "Sign up with Google" : "Continue with Google"}
            </span>
          </button>
        )}

        <div className={styles.divider}>or continue with email</div>

        <form onSubmit={handleEmailSubmit} className={styles.form}>
          {mode === "register" && (
            <div className={styles.fieldGroup}>
              <label htmlFor="auth-name" className={styles.label}>
                Full name
              </label>
              <div className={styles.inputWrap}>
                <User className={styles.inputIcon} />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Gaurav Pandey"
                  className={styles.input}
                  required
                />
              </div>
            </div>
          )}

          <div className={styles.fieldGroup}>
            <label htmlFor="auth-email" className={styles.label}>
              Email address
            </label>
            <div className={styles.inputWrap}>
              <Mail className={styles.inputIcon} />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="analyst@company.com"
                className={styles.input}
                required
              />
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="auth-password" className={styles.label}>
              Password
            </label>
            <div className={styles.inputWrap}>
              <Lock className={styles.inputIcon} />
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === "register" ? "Minimum 8 characters" : "Enter your password"
                }
                className={styles.input}
                required
              />
            </div>
          </div>

          {error && <p className={styles.errorText}>{error}</p>}

          <button type="submit" disabled={submitting} className={styles.submitBtn}>
            <span>
              {submitting
                ? "Authenticating..."
                : mode === "register"
                ? "Create Account with Email"
                : "Sign In with Email"}
            </span>
            <ArrowRight className={styles.iconSm} />
          </button>
        </form>

        <div className={styles.isolationNote}>
          <ShieldCheck className={styles.iconSm} />
          <span>
            Workspaces, filings, chats, and analyst notes are strictly isolated per user account.
          </span>
        </div>

        <p className={styles.helperNote}>
          Direct Google Sign-In &amp; Encrypted Email/Password Auth
        </p>
      </div>
    </div>
  );
}
