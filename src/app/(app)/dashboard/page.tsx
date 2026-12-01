import type { Metadata } from "next";
import Link from "next/link";
import { Palette, FileJson2, FolderPlus, Plus } from "lucide-react";
import { getDashboardData, type FolderCard, type ProjectCard } from "@/lib/data/dashboard";
import { userDisplayName } from "@/lib/user";
import { buttonVariants } from "@/components/ui/button";
import { PendingLink } from "@/components/app/pending-link";
import { Badge } from "@/components/ui/badge";
import { IdentifyForm } from "@/components/library/identify-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Dashboard" };
export const instant = false;

const quickActions = [
  { href: "/projects/new", label: "New project", icon: Plus },
  { href: "/folders/new", label: "Create folder", icon: FolderPlus },
  { href: "/library/identify", label: "Identify a color", icon: Palette },
  { href: "/analyze", label: "Analyze theme.json", icon: FileJson2 },
];

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function FolderGrid({ folders, emptyLabel }: { folders: FolderCard[]; emptyLabel: string }) {
  if (folders.length === 0) {
    return (
      <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {folders.map((folder) => (
        <Card key={folder.id} className="transition-colors hover:border-primary/40">
          <CardHeader>
            <CardTitle className="text-base">
              <Link href={`/folders/${folder.id}`} className="hover:underline">
                {folder.name}
              </Link>
            </CardTitle>
            <CardDescription>
              {plural(folder.projectCount, "project")} · {plural(folder.memberCount, "member")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{folder.ownerName ?? "Unknown owner"}</span>
            <Badge variant="outline">{folder.role}</Badge>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ProjectGrid({ projects }: { projects: ProjectCard[] }) {
  if (projects.length === 0) {
    return (
      <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
        No root-level projects yet. Create one here, or open a folder to see the projects it contains.
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => (
        <Card key={project.id} className="transition-colors hover:border-primary/40">
          <CardHeader>
            <CardTitle className="text-base">
              <Link href={`/projects/${project.id}`} className="hover:underline">
                {project.name}
              </Link>
            </CardTitle>
            <CardDescription>Updated {formatDate(project.updatedAt)}</CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {plural(project.colorCount, "color")} ·{" "}
            {plural(project.fontFamilyCount, "font family", "font families")}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default async function DashboardPage() {
  const data = await getDashboardData();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10">
      <header className="space-y-2">
        <h1>Workspace overview</h1>
        <p className="text-muted-foreground">
          {userDisplayName(data.user)} · {data.unreadNotifications} unread notification
          {data.unreadNotifications === 1 ? "" : "s"}
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <PendingLink key={action.href} href={action.href} className={buttonVariants({ variant: "outline" })}>
              <Icon />
              {action.label}
            </PendingLink>
          );
        })}
      </section>

      <section className="space-y-3">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2>Identify a color</h2>
            <p className="text-sm text-muted-foreground">
              Name any HEX value without creating a project. Identification is a preview.
            </p>
          </div>
          <PendingLink href="/library/identify" className="text-sm font-medium text-primary underline underline-offset-4">
            Open full tool
          </PendingLink>
        </header>
        <IdentifyForm embedded />
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2">
          My Folders
          <span className="text-xs font-normal text-muted-foreground" data-tabular>
            {data.folders.length}
          </span>
        </h2>
        <FolderGrid folders={data.folders} emptyLabel="No folders yet. Create one to collaborate." />
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2">
          Shared with me
          <span className="text-xs font-normal text-muted-foreground" data-tabular>
            {data.sharedFolders.length}
          </span>
        </h2>
        <FolderGrid
          folders={data.sharedFolders}
          emptyLabel="No folders have been shared with you."
        />
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2">
          Root-level projects
          <span className="text-xs font-normal text-muted-foreground" data-tabular>
            {data.privateProjects.length}
          </span>
        </h2>
        <ProjectGrid projects={data.privateProjects} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Recent activity</h2>
        {data.activities.length === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
            Changes to projects, folders, and memberships will appear here.
          </div>
        ) : (
          <div className="space-y-2">
            {data.activities.map((activity) => (
              <div key={activity.id} className="rounded-lg border px-4 py-3 text-sm">
                <p>{activity.summary}</p>
                <p className="text-xs text-muted-foreground">
                  {activity.eventType} · {formatDate(activity.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
