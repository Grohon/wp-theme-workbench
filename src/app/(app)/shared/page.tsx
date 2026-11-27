import type { Metadata } from "next";
import Link from "next/link";
import { respondToInvitation } from "@/lib/actions/folders";
import { getFoldersData } from "@/lib/data/folders";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Shared with me" };
export const instant = false;

export default async function SharedPage() {
  const data = await getFoldersData();
  const shared = data.folders.filter((folder) => folder.role !== "owner");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">
      <header>
        <h1>Shared with me</h1>
        <p className="text-muted-foreground">Folders other users have shared with you.</p>
      </header>

      {data.invitations.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">Pending invitations</h2>
          {data.invitations.map((invitation) => (
            <Card key={invitation.folderId}>
              <CardHeader>
                <CardTitle className="text-base">{invitation.folderName}</CardTitle>
                <CardDescription>Invited as {invitation.role}</CardDescription>
              </CardHeader>
              <CardContent className="flex gap-2">
                <form action={respondToInvitation}>
                  <input type="hidden" name="folderId" value={invitation.folderId} />
                  <input type="hidden" name="status" value="accepted" />
                  <Button type="submit" size="sm">Accept</Button>
                </form>
                <form action={respondToInvitation}>
                  <input type="hidden" name="folderId" value={invitation.folderId} />
                  <input type="hidden" name="status" value="declined" />
                  <Button type="submit" size="sm" variant="outline">Decline</Button>
                </form>
              </CardContent>
            </Card>
          ))}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Accepted folders</h2>
        {shared.length === 0 ? (
          <p className="text-sm text-muted-foreground">No shared folders yet.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {shared.map((folder) => (
              <Card key={folder.id}>
                <CardHeader>
                  <CardTitle className="text-base">
                    <Link href={`/folders/${folder.id}`} className="hover:underline">
                      {folder.name}
                    </Link>
                  </CardTitle>
                  <CardDescription>Owner: {folder.ownerName ?? "Unknown"}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>{folder.projectCount} projects</span>
                  <Badge variant="outline">{folder.role}</Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
