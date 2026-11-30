import { NextResponse } from "next/server";
import { z } from "zod";
import { parseThemeJson, validateThemeJson, type ThemeDocument } from "@/lib/domain/theme-json";
import { fetchSafeJson } from "@/lib/server/url-fetch";
import { createClient } from "@/lib/supabase/server";

const sourceSchema = z.object({
  kind: z.enum(["project", "paste", "url"]),
  projectId: z.union([z.string().uuid(), z.literal("")]).optional(),
  content: z.string().optional(),
  url: z.union([z.string().url(), z.literal("")]).optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = sourceSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid validation request." }, { status: 400 });

  try {
    const source = parsed.data;
    if (source.kind === "project") {
      if (!source.projectId) throw new Error("Choose a project.");
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Unauthorized");
      const { data, error } = await supabase
        .from("projects")
        .select("document")
        .eq("id", source.projectId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error || !data) throw new Error("Project not found.");
      return NextResponse.json({ diagnostics: validateThemeJson(data.document as ThemeDocument) });
    }

    let text = source.content ?? "";
    if (source.kind === "url") {
      if (!source.url) throw new Error("URL is required.");
      text = await fetchSafeJson(source.url);
    }
    const result = parseThemeJson(text);
    if (!result.ok) {
      return NextResponse.json({ parseError: result.error }, { status: 422 });
    }
    return NextResponse.json({ diagnostics: validateThemeJson(result.document) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Validation failed.";
    return NextResponse.json({ error: message }, { status: message === "Unauthorized" ? 401 : 400 });
  }
}
