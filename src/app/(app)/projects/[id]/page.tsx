import { Suspense } from "react";
import type { Metadata } from "next";
import { CardSkeleton } from "@/components/app/card-skeleton";
import { getProjectWorkspace } from "@/lib/data/project-workspace";
import { ProjectWorkspace } from "@/components/project/project-workspace";

export const metadata: Metadata = { title: "Project workspace" };

async function ProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProjectWorkspace(id);
  return <ProjectWorkspace project={project} />;
}

export default function ProjectWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl space-y-6">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      }
    >
      <ProjectDetail params={params} />
    </Suspense>
  );
}
