import type { Metadata } from "next";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import type { ColorCandidate } from "@/lib/domain/color";
import { createClient } from "@/lib/supabase/server";
import { SimilarityExplorer } from "@/components/color/similarity-explorer";

export const metadata: Metadata = { title: "Similar colors" };
export const instant = false;

export default async function SimilarColorsPage({
  searchParams,
}: {
  searchParams: Promise<{ hex?: string }>;
}) {
  await connection();
  await requireUser();
  const { hex } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("canonical_colors")
    .select("hex, name, slug")
    .order("name", { ascending: true })
    .limit(500);

  const colors: ColorCandidate[] = (data ?? []).map((color) => ({
    hex: color.hex,
    name: color.name,
    slug: color.slug,
  }));

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header>
        <h1>Similar colors</h1>
        <p className="text-muted-foreground">
          Explore perceptual neighbors without merging distinct HEX identities.
        </p>
      </header>
      <SimilarityExplorer initialHex={hex ?? ""} colors={colors} />
    </div>
  );
}
