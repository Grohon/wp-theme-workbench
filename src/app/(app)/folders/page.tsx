import type { Metadata } from "next";
import Link from "next/link";
import {
  createFolder,
  deleteFolder,
  inviteFolderMember,
  removeFolderMember,
  renameFolder,
  respondToInvitation,
  updateFolderMember,
} from "@/lib/actions/folders";
import { getFoldersData } from "@/lib/data/folders";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "My Folders" };
export const instant = false;

export default async function FoldersPage() {
  const data = await getFoldersData();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      <header>
        <h1>Folders</h1>
        <p className="text-muted-foreground">Folders you own and folders shared with you.</p>
      </header>

      {data.invitations.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">Invitations</h2>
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

      <Card>
        <CardHeader>
          <CardTitle>Create folder</CardTitle>
          <CardDescription>Folders are private until you invite members.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createFolder} className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1 space-y-2">
              <Label htmlFor="folder-name">Folder name</Label>
              <Input id="folder-name" name="name" placeholder="Client themes" required />
            </div>
            <div className="flex items-end">
              <Button type="submit">Create folder</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">All folders</h2>
        {data.folders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No folders yet.</p>
        ) : (
          <div className="space-y-4">
            {data.folders.map((folder) => {
              const members = data.membersByFolder[folder.id] ?? [];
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
                        <CardDescription>
                          {folder.projectCount} projects · Owner: {folder.ownerName ?? "Unknown"}
                        </CardDescription>
                      </div>
                      <Badge variant="outline">{folder.role}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1">
                      {members.map((member) => (
                        <div
                          key={member.userId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                        >
                          <span>
                            {member.name} <Badge variant="secondary">{member.role}</Badge>{" "}
                            <Badge variant="outline">{member.status}</Badge>
                          </span>
                          {folder.role === "owner" && member.role !== "owner" ? (
                            <div className="flex gap-2">
                              <form action={updateFolderMember}>
                                <input type="hidden" name="folderId" value={folder.id} />
                                <input type="hidden" name="userId" value={member.userId} />
                                <input
                                  type="hidden"
                                  name="role"
                                  value={member.role === "editor" ? "viewer" : "editor"}
                                />
                                <Button type="submit" size="xs" variant="outline">
                                  Make {member.role === "editor" ? "viewer" : "editor"}
                                </Button>
                              </form>
                              <form action={removeFolderMember}>
                                <input type="hidden" name="folderId" value={folder.id} />
                                <input type="hidden" name="userId" value={member.userId} />
                                <Button type="submit" size="xs" variant="destructive">
                                  Remove
                                </Button>
                              </form>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    {folder.role === "owner" ? (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <form action={renameFolder} className="space-y-2">
                          <input type="hidden" name="folderId" value={folder.id} />
                          <Label htmlFor={`rename-${folder.id}`}>Rename</Label>
                          <div className="flex gap-2">
                            <Input
                              id={`rename-${folder.id}`}
                              name="name"
                              defaultValue={folder.name}
                              required
                            />
                            <Button type="submit" size="sm" variant="outline">Save</Button>
                          </div>
                        </form>
                        <form
                          action={inviteFolderMember}
                          className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end"
                        >
                          <input type="hidden" name="folderId" value={folder.id} />
                          <div className="space-y-2">
                            <Label htmlFor={`invite-${folder.id}`}>Invite by email</Label>
                            <Input
                              id={`invite-${folder.id}`}
                              name="email"
                              type="email"
                              placeholder="developer@example.com"
                              required
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor={`invite-role-${folder.id}`}>Role</Label>
                            <select
                              id={`invite-role-${folder.id}`}
                              name="role"
                              defaultValue="editor"
                              className="h-8 rounded-md border bg-background px-2 text-sm"
                            >
                              <option value="editor">Editor</option>
                              <option value="viewer">Viewer</option>
                            </select>
                          </div>
                          <Button type="submit" size="sm">Invite</Button>
                        </form>
                        <form action={deleteFolder} className="space-y-2 sm:col-span-2">
                          <input type="hidden" name="folderId" value={folder.id} />
                          <Label htmlFor={`delete-${folder.id}`}>Delete folder</Label>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                id={`delete-${folder.id}`}
                                type="checkbox"
                                name="moveProjects"
                                value="true"
                                defaultChecked
                              />
                              Move projects to My Projects
                            </label>
                            <Button type="submit" size="sm" variant="destructive">
                              Delete
                            </Button>
                          </div>
                        </form>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
