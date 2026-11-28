import { SubmitButton } from "@/components/ui/submit-button";
import type { Metadata } from "next";
import Link from "next/link";
import { respondToInvitation } from "@/lib/actions/folders";
import { getFoldersData, type MemberItem } from "@/lib/data/folders";
import type { SidebarFolder } from "@/lib/data/navigation";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Shared with me" };
export const instant = false;

function SharedTree({
  folders,
  membersByFolder,
  depth = 0,
}: {
  folders: SidebarFolder[];
  membersByFolder: Record<string, MemberItem[]>;
  depth?: number;
}) {
  if (folders.length === 0) return null;
  return (
    <div className={depth > 0 ? "ml-5 space-y-2 border-l pl-4" : "space-y-2"}>
      {folders.map((folder) => (
        <div key={folder.id} className="space-y-2">
          <Link
            href={`/folders/${folder.id}`}
            className="flex items-center justify-between rounded-lg border px-4 py-3 transition-colors hover:border-primary/40"
          >
            <span className="font-medium">{folder.name}</span>
            <span className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground" data-tabular>
                {folder.totalCount} items
              </span>
              <Badge variant="outline">{folder.role}</Badge>
            </span>
          </Link>
          <SharedTree
            folders={folder.children}
            membersByFolder={membersByFolder}
            depth={depth + 1}
          />
        </div>
      ))}
    </div>
  );
}

export default async function SharedPage() {
  const data = await getFoldersData();

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <header>
        <h1>Shared with me</h1>
        <p className="text-muted-foreground">Folders other users have shared with you.</p>
      </header>

      {data.invitations.length > 0 ? (
        <section className="space-y-3">
          <h2>Pending invitations</h2>
          {data.invitations.map((invitation) => (
            <div key={invitation.folderId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
              <div>
                <p className="font-medium">{invitation.folderName}</p>
                <p className="text-xs text-muted-foreground">Invited as {invitation.role}</p>
              </div>
              <div className="flex gap-2">
                <form action={respondToInvitation}>
                  <input type="hidden" name="folderId" value={invitation.folderId} />
                  <input type="hidden" name="status" value="accepted" />
                  <SubmitButton type="submit" size="sm">Accept</SubmitButton>
                </form>
                <form action={respondToInvitation}>
                  <input type="hidden" name="folderId" value={invitation.folderId} />
                  <input type="hidden" name="status" value="declined" />
                  <SubmitButton type="submit" size="sm" variant="outline">Decline</SubmitButton>
                </form>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2>Accepted folders</h2>
        {data.sharedFolders.length === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
            No folders have been shared with you.
          </div>
        ) : (
          <SharedTree folders={data.sharedFolders} membersByFolder={data.membersByFolder} />
        )}
      </section>
    </div>
  );
}
