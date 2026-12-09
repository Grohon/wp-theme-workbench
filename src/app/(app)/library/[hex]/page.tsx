import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CardSkeleton } from "@/components/app/card-skeleton";
import { cacheLife } from "next/cache";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Color detail" };

async function getCanonicalColor(hex: string) {
  "use cache: private";
  cacheLife({ stale: 300 });
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases, source, algorithm_version, created_at")
    .eq("hex", hex)
    .maybeSingle();
  if (!data) notFound();
  return data;
}

async function ColorDetail({ params }: { params: Promise<{ hex: string }> }) {
  const { hex } = await params;
  const normalized = decodeURIComponent(hex).toUpperCase();
  const color = await getCanonicalColor(normalized);

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>{color.name}</CardTitle>
          <CardDescription>{color.hex}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="h-40 rounded-lg border" style={{ backgroundColor: color.hex }} />
          <p className="text-sm">Slug: <span className="font-mono">{color.slug}</span></p>
          <p className="text-sm">Source: {color.source ?? "unknown"}</p>
          <p className="text-sm">Algorithm version: {color.algorithm_version}</p>
          <Link href={`/similar?hex=${encodeURIComponent(color.hex)}`} className="inline-block text-sm underline">
            Explore similar colors
          </Link>
          <div className="flex flex-wrap gap-2">
            {((color.aliases ?? []) as string[]).map((alias: string) => (
              <Badge key={alias} variant="secondary">{alias}</Badge>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ColorDetailPage({
  params,
}: {
  params: Promise<{ hex: string }>;
}) {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ColorDetail params={params} />
    </Suspense>
  );
}
