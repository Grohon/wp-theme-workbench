import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Color detail" };
export const instant = false;

export default async function ColorDetailPage({
  params,
}: {
  params: Promise<{ hex: string }>;
}) {
  await connection();
  await requireUser();
  const { hex } = await params;
  const normalized = decodeURIComponent(hex).toUpperCase();
  const supabase = await createClient();
  const { data: color } = await supabase
    .from("canonical_colors")
    .select("hex, name, slug, naming_type, aliases, source, algorithm_version, review_status, created_at")
    .eq("hex", normalized)
    .maybeSingle();
  if (!color) notFound();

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
          <p className="text-sm">Naming type: {color.naming_type}</p>
          <p className="text-sm">Source: {color.source ?? "unknown"}</p>
          <p className="text-sm">Algorithm version: {color.algorithm_version}</p>
          <Link href={`/similar?hex=${encodeURIComponent(color.hex)}`} className="inline-block text-sm underline">
            Explore similar colors
          </Link>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{color.review_status}</Badge>
            {((color.aliases ?? []) as string[]).map((alias: string) => (
              <Badge key={alias} variant="secondary">{alias}</Badge>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
