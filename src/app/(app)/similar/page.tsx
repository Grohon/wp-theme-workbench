import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { requireUser } from "@/lib/auth";
import type { ColorCandidate } from "@/lib/domain/color";
import { createClient } from "@/lib/supabase/server";
import { SimilarityExplorer } from "@/components/color/similarity-explorer";

export const metadata: Metadata = { title: "Similar colors" };

async function getSimilarColors(): Promise<ColorCandidate[]> {
  "use cache: private";
  cacheLife({ stale: 300 });
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("canonical_colors")
    .select("hex, name, slug")
    .order("name", { ascending: true })
    .limit(500);
  return (data ?? []).map((color) => ({
    hex: color.hex,
    name: color.name,
    slug: color.slug,
  }));
}

export default async function SimilarColorsPage({
  searchParams,
}: {
  searchParams: Promise<{ hex?: string }>;
}) {
  const { hex } = await searchParams;
  const colors = await getSimilarColors();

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
