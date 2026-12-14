import React from "react";
import { useHandleSignInCallback } from "@logto/react";
import styles from "./LoginView.module.css";

export default function LogtoCallback({ onDone }) {
  const { isLoading, error } = useHandleSignInCallback(() => {
    window.history.replaceState({}, document.title, "/");
    onDone?.();
  });

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.brandHeader}>
          <div className={styles.brandLogo}>FL</div>
          <div>
            <h1 className={styles.brandTitle}>Signing you in...</h1>
            <p className={styles.brandSubtitle}>
              Completing Logto authentication and loading your isolated workspaces.
            </p>
          </div>
        </div>
        {error && (
          <p className={styles.errorText}>
            Authentication callback failed: {error.message}
          </p>
        )}
        {!isLoading && error && (
          <button
            type="button"
            onClick={() => {
              window.location.href = "/";
            }}
            className={styles.submitBtn}
          >
            Return to Sign In
          </button>
        )}
      </div>
    </div>
  );
}
