import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeThemeJson, parseThemeJson, type ThemeDocument } from "@/lib/domain/theme-json";
import { fetchSafeJson } from "@/lib/server/url-fetch";
import { createClient } from "@/lib/supabase/server";

const requestSchema = z.object({
  source: z.enum(["paste", "url"]),
  content: z.string().optional(),
  url: z.union([z.string().url(), z.literal("")]).optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid analysis request." }, { status: 400 });
  }

  let text = parsed.data.content ?? "";
  if (parsed.data.source === "url") {
    if (!parsed.data.url) {
      return NextResponse.json({ error: "URL is required." }, { status: 400 });
    }
    try {
      text = await fetchSafeJson(parsed.data.url);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "URL fetch failed." },
        { status: 400 },
      );
    }
  }

  const result = parseThemeJson(text);
  if (!result.ok) return NextResponse.json({ parseError: result.error }, { status: 422 });

  return NextResponse.json({
    analysis: analyzeThemeJson(result.document as ThemeDocument),
    document: result.document,
  });
}
