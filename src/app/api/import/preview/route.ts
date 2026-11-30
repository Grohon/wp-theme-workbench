import { NextResponse } from "next/server";
import { z } from "zod";
import {
  mergeThemeJson,
  parseThemeJson,
  previewTheme,
  replaceThemeJson,
  type ThemeDocument,
} from "@/lib/domain/theme-json";
import { fetchSafeJson } from "@/lib/server/url-fetch";
import { createClient } from "@/lib/supabase/server";

const previewSchema = z.object({
  source: z.enum(["paste", "url"]),
  content: z.string().optional(),
  url: z.union([z.string().url(), z.literal("")]).optional(),
  mode: z.enum(["create", "replace", "merge"]),
  projectId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const authClient = await createClient();
  const {
    data: { user },
  } = await authClient.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = previewSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid preview request." }, { status: 400 });
  }

  let text = parsed.data.content ?? "";
  if (parsed.data.source === "url") {
    if (!parsed.data.url) return NextResponse.json({ error: "URL is required." }, { status: 400 });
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
  const imported = result.document;

  if (parsed.data.mode === "create") {
    return NextResponse.json({
      document: imported,
      diff: [],
      summary: { added: 0, updated: 0, preserved: 0, removed: 0 },
      theme: previewTheme(imported),
    });
  }

  if (!parsed.data.projectId) {
    return NextResponse.json({ error: "Choose a project for replace or merge." }, { status: 400 });
  }

  // Authentication was verified at the start of this handler; reuse that user.
  const supabase = await createClient();
  const { data: project, error } = await supabase
    .from("projects")
    .select("document")
    .eq("id", parsed.data.projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error || !project) return NextResponse.json({ error: "Project not found." }, { status: 404 });

  const outcome =
    parsed.data.mode === "merge"
      ? mergeThemeJson(project.document as ThemeDocument, imported)
      : replaceThemeJson(project.document as ThemeDocument, imported);

  const summary = { added: 0, updated: 0, preserved: 0, removed: 0 };
  for (const entry of outcome.diff) summary[entry.kind] += 1;

  return NextResponse.json({
    document: outcome.document,
    diff: outcome.diff,
    summary,
    theme: previewTheme(imported),
  });
}
