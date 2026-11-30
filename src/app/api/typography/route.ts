import { NextResponse } from "next/server";
import { z } from "zod";
import { extractTypography, parseThemeJson, type ThemeDocument } from "@/lib/domain/theme-json";
import { fetchSafeJson } from "@/lib/server/url-fetch";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  kind: z.enum(["project", "paste", "url"]),
  projectId: z.union([z.string().uuid(), z.literal("")]).optional(),
  content: z.string().optional(),
  url: z.union([z.string().url(), z.literal("")]).optional(),
});

export async function POST(request: Request) {
  const authClient = await createClient();
  const {
    data: { user },
  } = await authClient.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  try {
    const source = parsed.data;
    let document: ThemeDocument;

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
      document = data.document as ThemeDocument;
    } else {
      let text = source.content ?? "";
      if (source.kind === "url") {
        if (!source.url) throw new Error("URL is required.");
        text = await fetchSafeJson(source.url);
      }
      const result = parseThemeJson(text);
      if (!result.ok) return NextResponse.json({ parseError: result.error }, { status: 422 });
      document = result.document;
    }

    return NextResponse.json(extractTypography(document));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    return NextResponse.json({ error: message }, { status: message === "Unauthorized" ? 401 : 400 });
  }
}
