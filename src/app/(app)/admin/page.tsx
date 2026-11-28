import type { Metadata } from "next";
import {
  addCanonicalAlias,
  removeCanonicalAlias,
  renameCanonicalColor,
  setAdminStatus,
  setCanonicalReviewStatus,
} from "@/lib/actions/admin";
import { getAdminData } from "@/lib/data/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Admin Center" };
export const instant = false;

export default async function AdminPage() {
  const data = await getAdminData();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header>
        <h1>Admin Center</h1>
        <p className="text-muted-foreground">Users, canonical colors, and color intelligence.</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader><CardTitle>{data.users.length}</CardTitle><CardDescription>Users</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{data.colors.length}</CardTitle><CardDescription>Canonical colors</CardDescription></CardHeader></Card>
        <Card><CardHeader><CardTitle>{data.recommendations.length}</CardTitle><CardDescription>Naming recommendations</CardDescription></CardHeader></Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
          <CardDescription>Administrator status is separate from folder ownership.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.users.map((user) => (
            <div key={user.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
              <div>
                <p>{user.display_name || `${user.first_name} ${user.last_name}`.trim() || "Unnamed"}</p>
                <p className="text-xs text-muted-foreground">{user.email}</p>
              </div>
              <div className="flex items-center gap-2">
                {user.is_admin ? <Badge>Admin</Badge> : null}
                <form action={setAdminStatus}>
                  <input type="hidden" name="userId" value={user.id} />
                  <input type="hidden" name="isAdmin" value={user.is_admin ? "false" : "true"} />
                  <Button type="submit" size="xs" variant="outline">
                    {user.is_admin ? "Remove admin" : "Make admin"}
                  </Button>
                </form>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Canonical colors</CardTitle>
          <CardDescription>
            HEX identities are immutable. Names, aliases, and review status are administrator-managed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.colors.map((color) => {
            const aliases = data.aliases.filter((alias) => alias.hex === color.hex);
            return (
              <div key={color.hex} className="space-y-3 rounded-md border px-3 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="h-6 w-6 rounded border" style={{ backgroundColor: color.hex }} />
                    <div>
                      <p>
                        {color.name} <span className="font-mono text-xs text-muted-foreground">{color.hex}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {color.color_family ?? "Unclassified"} · {color.algorithm_version}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{color.review_status}</Badge>
                    {color.review_status !== "approved" ? (
                      <form action={setCanonicalReviewStatus}>
                        <input type="hidden" name="hex" value={color.hex} />
                        <input type="hidden" name="status" value="approved" />
                        <Button type="submit" size="xs">Approve</Button>
                      </form>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <form action={renameCanonicalColor} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="hex" value={color.hex} />
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground" htmlFor={`rename-${color.hex}`}>
                        Canonical name
                      </label>
                      <Input id={`rename-${color.hex}`} name="name" defaultValue={color.name} className="h-8 w-44" />
                    </div>
                    <Button type="submit" size="xs" variant="outline">Save name</Button>
                  </form>
                  <form action={addCanonicalAlias} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="hex" value={color.hex} />
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground" htmlFor={`alias-${color.hex}`}>
                        Add alias
                      </label>
                      <Input id={`alias-${color.hex}`} name="alias" placeholder="Alternate name" className="h-8 w-40" required />
                    </div>
                    <Button type="submit" size="xs" variant="outline">Add</Button>
                  </form>
                </div>
                {aliases.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {aliases.map((alias) => (
                      <div key={alias.id} className="flex items-center gap-2 rounded-md border px-2 py-1 text-xs">
                        <span>{alias.alias}</span>
                        <form action={removeCanonicalAlias}>
                          <input type="hidden" name="hex" value={color.hex} />
                          <input type="hidden" name="aliasId" value={alias.id} />
                          <Button type="submit" size="xs" variant="ghost">Remove</Button>
                        </form>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Naming recommendations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {data.recommendations.length === 0 ? (
            <p className="text-muted-foreground">No recommendations.</p>
          ) : (
            data.recommendations.map((item) => (
              <div key={item.id} className="rounded-md border px-3 py-2">
                <p>{item.suggested_name} <span className="font-mono text-xs">{item.hex}</span></p>
                <p className="text-xs text-muted-foreground">{item.status}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
