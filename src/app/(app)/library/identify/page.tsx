import type { Metadata } from "next";
import { IdentifyForm } from "@/components/library/identify-form";

export const metadata: Metadata = { title: "Identify a color" };
export const instant = false;

export default async function IdentifyPage({
  searchParams,
}: {
  searchParams: Promise<{ hex?: string }>;
}) {
  const { hex } = await searchParams;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <header>
        <h1>Identify a color</h1>
        <p className="text-muted-foreground">
          Name a HEX value from canonical records, project evidence, or the standard dictionary.
        </p>
      </header>
      <IdentifyForm initialHex={hex ?? ""} />
    </div>
  );
}
