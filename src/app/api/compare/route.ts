import { NextResponse } from "next/server";
import { z } from "zod";
import {
  compareThemes,
  parseThemeJson,
  type ThemeDocument,
} from "@/lib/domain/theme-json";
import { fetchSafeJson } from "@/lib/server/url-fetch";
import { createClient } from "@/lib/supabase/server";

const optionalUuid = z.union([z.string().uuid(), z.literal("")]).optional();
const optionalUrl = z.union([z.string().url(), z.literal("")]).optional();

const sourceSchema = z.object({
  kind: z.enum(["project", "paste", "url"]),
  projectId: optionalUuid,
  content: z.string().optional(),
  url: optionalUrl,
  label: z.string().max(160).optional(),
});

const requestSchema = z.object({
  base: sourceSchema,
  target: sourceSchema,
});

type ResolvedSource = {
  name: string;
  document: ThemeDocument;
};

async function resolveSource(source: z.infer<typeof sourceSchema>): Promise<ResolvedSource> {
  if (source.kind === "project") {
    if (!source.projectId) throw new Error("Choose a project.");
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Unauthorized");
    const { data, error } = await supabase
      .from("projects")
      .select("name, document")
      .eq("id", source.projectId)
      .is("deleted_at", null)
      .maybeSingle();
    if (error || !data) throw new Error("Project not found.");
    return { name: data.name, document: data.document as ThemeDocument };
  }

  let text = source.content ?? "";
  let fallbackName = source.label ?? "Pasted document";
  if (source.kind === "url") {
    if (!source.url) throw new Error("URL is required.");
    text = await fetchSafeJson(source.url);
    fallbackName = source.label ?? new URL(source.url).hostname;
  }

  const parsed = parseThemeJson(text);
  if (!parsed.ok) {
    throw new Error(`${parsed.error.message} (line ${parsed.error.line})`);
  }
  return { name: fallbackName, document: parsed.document };
}

export async function POST(request: Request) {
  const authClient = await createClient();
  const {
    data: { user },
  } = await authClient.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    return NextResponse.json({ error: `Invalid comparison request: ${detail}` }, { status: 400 });
  }

  try {
    const [base, target] = await Promise.all([
      resolveSource(parsed.data.base),
      resolveSource(parsed.data.target),
    ]);
    return NextResponse.json(compareThemes(base.name, base.document, target.name, target.document));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Comparison failed.";
    const status = message === "Unauthorized" ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
