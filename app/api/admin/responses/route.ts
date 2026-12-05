import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { adminError, handleAdminRouteError } from "@/lib/api/admin-response";
import { listResponsesPage, timestampToIso } from "@/lib/db";

export const runtime = "nodejs";

const LlmTypeParamSchema = z.enum(["Bangla-specific", "Multilingual"]);

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);

    const sp = request.nextUrl.searchParams;
    const cursor = sp.get("cursor");

    const rawLlmType = sp.get("llm_type");
    const llmType = rawLlmType ? LlmTypeParamSchema.parse(rawLlmType) : null;

    const rawPageType = sp.get("page_type");
    let pageType: 1 | 2 | null = null;
    if (rawPageType !== null && rawPageType !== "") {
      if (rawPageType === "1") pageType = 1;
      else if (rawPageType === "2") pageType = 2;
      else return adminError(400, "INVALID_INPUT", "page_type must be 1 or 2.");
    }

    const rawAttention = sp.get("attention");
    let attention: boolean | null = null;
    if (rawAttention !== null && rawAttention !== "") {
      if (rawAttention === "true" || rawAttention === "1") attention = true;
      else if (rawAttention === "false" || rawAttention === "0") attention = false;
      else return adminError(400, "INVALID_INPUT", "attention must be true or false.");
    }

    const page = await listResponsesPage({
      cursor,
      llmType,
      pageType,
      attention,
    });

    return NextResponse.json(
      {
        items: page.items.map((item) => ({
          ...item,
          shown_at: timestampToIso(item.shown_at),
          first_answer_at: timestampToIso(item.first_answer_at),
          submitted_at: timestampToIso(item.submitted_at),
        })),
        next_cursor: page.next_cursor,
        has_more: page.has_more,
      },
      { status: 200 }
    );
  } catch (err) {
    return handleAdminRouteError(err);
  }
}
