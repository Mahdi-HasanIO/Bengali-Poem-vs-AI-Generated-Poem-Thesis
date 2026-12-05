import "server-only";
import fs from "node:fs";
import path from "node:path";
import { getAuth } from "firebase-admin/auth";
import { adminRef, getAdminApp, timestampFromMillis } from "@/lib/db";
import { normalizeAndValidateEmail } from "@/lib/auth/email";

function loadEnvLocalIfPresent() {
  const envLocalPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }
}

function parseArgs(argv: string[]) {
  let email = "test-admin@example.com";
  let addedBy = process.env.SUPERADMIN_EMAIL || "superadmin@example.com";
  let superadminOnly = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--email" && argv[i + 1]) {
      email = argv[++i]!;
    } else if (arg === "--added-by" && argv[i + 1]) {
      addedBy = argv[++i]!;
    } else if (arg === "--superadmin") {
      superadminOnly = true;
    }
  }

  return {
    email: normalizeAndValidateEmail(email),
    addedBy: normalizeAndValidateEmail(addedBy),
    superadminOnly,
  };
}

async function main() {
  loadEnvLocalIfPresent();

  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    console.error(
      "Refusing to run add-test-admin: both FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST must be set."
    );
    process.exit(1);
  }

  const { email, addedBy, superadminOnly } = parseArgs(process.argv.slice(2));
  const auth = getAuth(getAdminApp());

  let uid: string;
  try {
    const existing = await auth.getUserByEmail(email);
    uid = existing.uid;
  } catch {
    uid = `emu_${Buffer.from(email).toString("hex").slice(0, 20)}`;
    await auth.importUsers([
      {
        uid,
        email,
        emailVerified: true,
        displayName: email.split("@")[0],
        providerData: [
          {
            uid: `google_${uid}`,
            email,
            providerId: "google.com",
          },
        ],
      },
    ]);
  }

  if (!superadminOnly) {
    const nowTs = timestampFromMillis(Date.now());
    await adminRef(email).set({
      email,
      role: "admin",
      added_by: addedBy,
      added_at: nowTs,
      uid: null,
      last_login_at: null,
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        email,
        uid,
        role: superadminOnly ? "superadmin (Auth user only)" : "admin (Auth user + admins allowlist)",
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("add-test-admin failed:", err);
  process.exit(1);
});
