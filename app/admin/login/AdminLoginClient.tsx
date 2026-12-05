"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from "firebase/auth";
import { FormCard, PrimaryButton } from "@/components/form";

let emulatorConnected = false;

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  if (code === "auth/unauthorized-domain") {
    const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
    return `Domain "${host}" is not authorized for Firebase sign-in. Add it under Firebase Authentication → Settings → Authorized domains.`;
  }
  return err instanceof Error ? err.message : "Sign-in failed.";
}

interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
}

function getClientAuth(
  firebaseConfig: FirebaseWebConfig,
  authEmulatorHost: string | null
): Auth {
  const app: FirebaseApp =
    getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

  const auth = getAuth(app);
  if (authEmulatorHost && !emulatorConnected) {
    connectAuthEmulator(auth, `http://${authEmulatorHost}`, {
      disableWarnings: true,
    });
    emulatorConnected = true;
  }
  return auth;
}

export function AdminLoginClient({
  studyTitle,
  firebaseConfig,
  authEmulatorHost,
}: {
  studyTitle: string;
  firebaseConfig: FirebaseWebConfig;
  authEmulatorHost: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exchangeToken = useCallback(
    async (idToken: string, auth: Auth) => {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });

      if (res.ok) {
        router.push("/admin");
        router.refresh();
        return;
      }

      await signOut(auth).catch(() => {});
      if (res.status >= 500) {
        setError("Sign-in failed on the server. Please check server configuration and try again.");
      } else {
        setError("This Google account does not have admin access.");
      }
    },
    [router]
  );

  useEffect(() => {
    let active = true;
    const auth = getClientAuth(firebaseConfig, authEmulatorHost);
    getRedirectResult(auth)
      .then(async (cred) => {
        if (!active || !cred) return;
        setBusy(true);
        const idToken = await cred.user.getIdToken();
        await exchangeToken(idToken, auth);
      })
      .catch((err) => {
        if (!active) return;
        setError(formatAuthError(err));
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [exchangeToken, firebaseConfig, authEmulatorHost]);

  async function handleGoogleLogin() {
    setError(null);
    setBusy(true);
    const auth = getClientAuth(firebaseConfig, authEmulatorHost);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    try {
      const cred = await signInWithPopup(auth, provider);
      const idToken = await cred.user.getIdToken();
      await exchangeToken(idToken, auth);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (
        code === "auth/popup-blocked" ||
        code === "auth/operation-not-supported-in-this-environment"
      ) {
        await signInWithRedirect(auth, provider);
        return;
      }
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-login-shell">
      <FormCard accentTop>
        <p className="admin-muted" style={{ marginBottom: "8px" }}>
          {studyTitle}
        </p>
        <h1 className="header-card__title">Admin sign-in</h1>
        <div style={{ marginTop: "16px" }}>
          <PrimaryButton onClick={handleGoogleLogin} disabled={busy}>
            {busy ? "Signing in..." : "Continue with Google"}
          </PrimaryButton>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <p className="admin-login-note">
          Access is limited to researchers added by the study administrator.
        </p>
      </FormCard>
    </main>
  );
}
