import type { Metadata } from "next";
import { IdentifyForm } from "@/components/library/identify-form";

export const metadata: Metadata = { title: "Identify a color" };

export default function IdentifyPage() {
  return <IdentifyForm />;
}
