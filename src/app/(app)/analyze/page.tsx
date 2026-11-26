import type { Metadata } from "next";
import { AnalyzeForm } from "@/components/analyze/analyze-form";

export const metadata: Metadata = { title: "Analyze theme.json" };

export default function AnalyzePage() {
  return <AnalyzeForm />;
}
