import { SubmitButton } from "@/components/ui/submit-button";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import {
  createFolder,
  deleteFolder,
  inviteFolderMember,
  removeFolderMember,
  renameFolder,
  respondToInvitation,
  updateFolderMember,
} from "@/lib/actions/folders";
import { getFoldersData, type MemberItem } from "@/lib/data/folders";
import type { SidebarFolder } from "@/lib/data/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/select-native";

export const metadata: Metadata = { title: "My Folders" };
export const instant = false;

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function FolderTree({
  folders,
  membersByFolder,
  depth = 0,
}: {
  folders: SidebarFolder[];
  membersByFolder: Record<string, MemberItem[]>;
  depth?: number;
}) {
  return (
    <div className={depth > 0 ? "ml-5 space-y-3 border-l pl-4" : "space-y-3"}>
      {folders.map((folder) => {
        const members = membersByFolder[folder.id] ?? [];
        return (
          <Card key={folder.id}>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    <Link href={`/folders/${folder.id}`} className="hover:underline">
                      {folder.name}
                    </Link>
                  </CardTitle>
                  <CardDescription data-tabular>
                    {plural(folder.totalCount, "project")} in this branch ·{" "}
                    {plural(folder.children.length, "nested folder")}
                  </CardDescription>
                </div>
                <Badge variant="outline">{folder.role}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {members.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {members.map((member) => (
                    <div
                      key={member.userId}
                      className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm"
                    >
                      <span className="font-medium">{member.name}</span>
                      <Badge variant="secondary">{member.role}</Badge>
                      <Badge variant="outline">{member.status}</Badge>
                    </div>
                  ))}
                </div>
              ) : null}

              {folder.role === "owner" || folder.role === "editor" ? (
                <details className="group border-t pt-3">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                    <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
                    Manage folder
                  </summary>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <form action={createFolder} className="space-y-2">
                      <input type="hidden" name="parentId" value={folder.id} />
                      <Label htmlFor={`subfolder-${folder.id}`}>New nested folder</Label>
                      <div className="flex gap-2">
                        <Input id={`subfolder-${folder.id}`} name="name" placeholder="Assets" required />
                        <SubmitButton type="submit" size="sm" variant="outline">Add</SubmitButton>
                      </div>
                    </form>
                    {folder.role === "owner" ? (
                      <form action={renameFolder} className="space-y-2">
                        <input type="hidden" name="folderId" value={folder.id} />
                        <Label htmlFor={`rename-${folder.id}`}>Rename</Label>
                        <div className="flex gap-2">
                          <Input id={`rename-${folder.id}`} name="name" defaultValue={folder.name} required />
                          <SubmitButton type="submit" size="sm" variant="outline">Save</SubmitButton>
                        </div>
                      </form>
                    ) : null}
                    {folder.role === "owner" ? (
                      <form action={inviteFolderMember} className="space-y-2">
                        <input type="hidden" name="folderId" value={folder.id} />
                        <Label htmlFor={`invite-${folder.id}`}>Invite by email</Label>
                        <div className="flex gap-2">
                          <Input id={`invite-${folder.id}`} name="email" type="email" required />
                          <NativeSelect name="role" defaultValue="editor" className="w-28">
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </NativeSelect>
                          <SubmitButton type="submit" size="sm">Invite</SubmitButton>
                        </div>
                      </form>
                    ) : null}
                    {folder.role === "owner" ? (
                      <div className="space-y-2 sm:col-span-2">
                        <p className="text-sm font-medium">Member access</p>
                        {members.filter((member) => member.role !== "owner").length === 0 ? (
                          <p className="text-sm text-muted-foreground">No additional members.</p>
                        ) : (
                          members
                            .filter((member) => member.role !== "owner")
                            .map((member) => (
                              <div
                                key={member.userId}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                              >
                                <span>{member.name}</span>
                                <div className="flex gap-2">
                                  <form action={updateFolderMember}>
                                    <input type="hidden" name="folderId" value={folder.id} />
                                    <input type="hidden" name="userId" value={member.userId} />
                                    <input
                                      type="hidden"
                                      name="role"
                                      value={member.role === "editor" ? "viewer" : "editor"}
                                    />
                                    <SubmitButton type="submit" size="xs" variant="outline">
                                      Make {member.role === "editor" ? "viewer" : "editor"}
                                    </SubmitButton>
                                  </form>
                                  <form action={removeFolderMember}>
                                    <input type="hidden" name="folderId" value={folder.id} />
                                    <input type="hidden" name="userId" value={member.userId} />
                                    <SubmitButton type="submit" size="xs" variant="destructive">Remove</SubmitButton>
                                  </form>
                                </div>
                              </div>
                            ))
                        )}
                      </div>
                    ) : null}
                  </div>
                </details>
              ) : null}

              {folder.role === "owner" ? (
                <form action={deleteFolder} className="flex flex-wrap items-center gap-3 border-t pt-3">
                  <input type="hidden" name="folderId" value={folder.id} />
                  <label htmlFor={`delete-${folder.id}`} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      id={`delete-${folder.id}`}
                      type="checkbox"
                      name="moveProjects"
                      value="true"
                      defaultChecked
                    />
                    Move contained projects to workspace root
                  </label>
                  <SubmitButton type="submit" size="sm" variant="destructive">Delete</SubmitButton>
                </form>
              ) : null}

              {folder.children.length > 0 ? (
                <FolderTree
                  folders={folder.children}
                  membersByFolder={membersByFolder}
                  depth={depth + 1}
                />
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export default async function FoldersPage() {
  const data = await getFoldersData();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      <header>
        <h1>Folders</h1>
        <p className="text-muted-foreground">
          Your workspace tree and folders shared with you.
        </p>
      </header>

      {data.invitations.length > 0 ? (
        <section className="space-y-3">
          <h2>Invitations</h2>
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
                  <SubmitButton type="submit" size="sm">Accept</SubmitButton>
                </form>
                <form action={respondToInvitation}>
                  <input type="hidden" name="folderId" value={invitation.folderId} />
                  <input type="hidden" name="status" value="declined" />
                  <SubmitButton type="submit" size="sm" variant="outline">Decline</SubmitButton>
                </form>
              </CardContent>
            </Card>
          ))}
        </section>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>New folder</CardTitle>
          <CardDescription>Add a root folder to your workspace.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createFolder} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="folder-name">Folder name</Label>
              <Input id="folder-name" name="name" placeholder="Client themes" required />
            </div>
            <SubmitButton type="submit">Create folder</SubmitButton>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2>Workspace</h2>
        {data.workspaceFolders.length === 0 && data.workspaceProjects === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
            Your workspace is empty. Create a folder or a project to begin.
          </div>
        ) : (
          <FolderTree folders={data.workspaceFolders} membersByFolder={data.membersByFolder} />
        )}
      </section>

      <section className="space-y-3">
        <h2>Shared with me</h2>
        {data.sharedFolders.length === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
            No folders have been shared with you.
          </div>
        ) : (
          <FolderTree folders={data.sharedFolders} membersByFolder={data.membersByFolder} />
        )}
      </section>
    </div>
  );
}
