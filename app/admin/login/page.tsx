import { getConsent } from "@/lib/data";
import { AdminLoginClient } from "./AdminLoginClient";

export const dynamic = "force-dynamic";

export default function AdminLoginPage() {
  const consent = getConsent();
  const authEmulatorHost =
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    null;

  const projectId = authEmulatorHost
    ? process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry"
    : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-bangla-poetry";

  const firebaseConfig = {
    apiKey: authEmulatorHost
      ? "demo-api-key"
      : process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-api-key",
    authDomain: authEmulatorHost
      ? `${projectId}.firebaseapp.com`
      : process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId,
  };

  return (
    <AdminLoginClient
      studyTitle={consent.title}
      firebaseConfig={firebaseConfig}
      authEmulatorHost={authEmulatorHost}
    />
  );
}
