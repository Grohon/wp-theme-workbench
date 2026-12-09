import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** `.or()` treats dots, commas and parentheses as filter syntax, not data. */
function escapePostgrestValue(value: string): string {
  return encodeURIComponent(value).replace(/[().,]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const type = searchParams.get("type");

  let builder = supabase
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases")
    .order("name", { ascending: true })
    .limit(200);
  if (type === "standard" || type === "descriptive") builder = builder.eq("naming_type", type);
  if (query) {
    const pattern = `%${escapePostgrestValue(query)}%`;
    builder = builder.or(
      `name.ilike.${pattern},slug.ilike.${pattern},hex.ilike.${pattern}`,
    );
  }

  const { data, error } = await builder;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ colors: data ?? [] });
}
