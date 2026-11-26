import type { Metadata } from "next";
import Link from "next/link";
import { Palette, FileJson2, FolderPlus, Plus } from "lucide-react";
import { getDashboardData, type FolderCard, type ProjectCard } from "@/lib/data/dashboard";
import { userDisplayName } from "@/lib/user";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  { href: "/library/identify", label: "Color name", icon: Palette },
  { href: "/analyze", label: "Analyze theme.json", icon: FileJson2 },
];

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function FolderGrid({ folders, emptyLabel }: { folders: FolderCard[]; emptyLabel: string }) {
  if (folders.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {folders.map((folder) => (
        <Card key={folder.id}>
          <CardHeader>
            <CardTitle className="text-base">{folder.name}</CardTitle>
            <CardDescription>
              {folder.projectCount} projects · {folder.memberCount} members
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
    return <p className="text-sm text-muted-foreground">No projects yet.</p>;
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {projects.map((project) => (
        <Card key={project.id}>
          <CardHeader>
            <CardTitle className="text-base">
              <Link href={`/projects/${project.id}`} className="hover:underline">
                {project.name}
              </Link>
            </CardTitle>
            <CardDescription>Updated {formatDate(project.updatedAt)}</CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {project.colorCount} colors · {project.fontFamilyCount} font families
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
        <h1 className="text-3xl font-semibold tracking-tight">
          Welcome, {userDisplayName(data.user)}
        </h1>
        <p className="text-muted-foreground">
          {data.unreadNotifications} unread notification
          {data.unreadNotifications === 1 ? "" : "s"}
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <Link key={action.href} href={action.href} className={buttonVariants({ variant: "outline" })}>
              <Icon />
              {action.label}
            </Link>
          );
        })}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">My Folders</h2>
        <FolderGrid folders={data.folders} emptyLabel="No folders yet. Create one to collaborate." />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Shared with me</h2>
        <FolderGrid
          folders={data.sharedFolders}
          emptyLabel="No folders have been shared with you."
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">My Projects</h2>
        <ProjectGrid projects={data.privateProjects} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Recent activity</h2>
        {data.activities.length === 0 ? (
          <p className="text-sm text-muted-foreground">No recent activity.</p>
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
