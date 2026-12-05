import { NextResponse } from "next/server";
import { getDbMetrics, resetDbMetrics } from "@/lib/db/metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Debug counters for performance measurement (docs/PERFORMANCE.md).
 * Exists only when the server runs against the Firestore emulator AND
 * BP_DEBUG_METRICS=1. Everywhere else (production) it answers 404.
 */
function enabled(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST) && process.env.BP_DEBUG_METRICS === "1";
}

export async function GET() {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  return NextResponse.json(getDbMetrics());
}

export async function DELETE() {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  resetDbMetrics();
  return NextResponse.json({ ok: true });
}
