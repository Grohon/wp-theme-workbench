import type { Metadata } from "next";
import { ContrastChecker } from "@/components/color/contrast-checker";

export const metadata: Metadata = { title: "Contrast checker" };

export default function ContrastPage() {
  return <ContrastChecker />;
}
