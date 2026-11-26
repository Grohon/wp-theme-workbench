import type { Metadata } from "next";
import { getProjectWorkspace } from "@/lib/data/project-workspace";
import { ProjectWorkspace } from "@/components/project/project-workspace";

export const metadata: Metadata = { title: "Project workspace" };
export const instant = false;

export default async function ProjectWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const project = await getProjectWorkspace(id);
  return <ProjectWorkspace project={project} />;
}
