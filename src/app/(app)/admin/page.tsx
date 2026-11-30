import { SubmitButton } from "@/components/ui/submit-button";
import type { Metadata } from "next";
import {
  addCanonicalAlias,
  removeCanonicalAlias,
  renameCanonicalColor,
  reviewNamingRecommendation,
  reviewNamingSuggestion,
  setAdminStatus,
  setCanonicalReviewStatus,
  updateNamingSettings,
  updateRetentionSettings,
} from "@/lib/actions/admin";
import { getAdminData } from "@/lib/data/admin";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select-native";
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
                  <SubmitButton type="submit" size="xs" variant="outline">
                    {user.is_admin ? "Remove admin" : "Make admin"}
                  </SubmitButton>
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
                        <SubmitButton type="submit" size="xs">Approve</SubmitButton>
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
                    <SubmitButton type="submit" size="xs" variant="outline">Save name</SubmitButton>
                  </form>
                  <form action={addCanonicalAlias} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="hex" value={color.hex} />
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground" htmlFor={`alias-${color.hex}`}>
                        Add alias
                      </label>
                      <Input id={`alias-${color.hex}`} name="alias" placeholder="Alternate name" className="h-8 w-40" required />
                    </div>
                    <SubmitButton type="submit" size="xs" variant="outline">Add</SubmitButton>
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
                          <SubmitButton type="submit" size="xs" variant="ghost">Remove</SubmitButton>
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
          <CardDescription>
            Evidence that conflicts with an established canonical name. Accepting preserves the
            previous name as an alias.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {data.recommendations.length === 0 ? (
            <p className="text-muted-foreground">No recommendations.</p>
          ) : (
            data.recommendations.map((item) => {
              const autoApproved = item.status === "accepted" && data.settings?.auto_approve_high;
              return (
                <div key={item.id} className="space-y-2 rounded-md border px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p>
                      {item.suggested_name} <span className="font-mono text-xs text-muted-foreground">{item.hex}</span>
                    </p>
                    <Badge variant={autoApproved ? "default" : item.status === "pending" ? "secondary" : "outline"}>
                      {autoApproved ? "Auto-approved" : item.status}
                    </Badge>
                  </div>
                  {item.previous_name ? (
                    <p className="text-xs text-muted-foreground">Replaces: {item.previous_name}</p>
                  ) : null}
                  {item.status === "pending" ? (
                    <div className="flex flex-wrap gap-2">
                      <form action={reviewNamingRecommendation}>
                        <input type="hidden" name="recommendationId" value={item.id} />
                        <input type="hidden" name="status" value="accepted" />
                        <SubmitButton type="submit" size="xs">Accept</SubmitButton>
                      </form>
                      <form action={reviewNamingRecommendation}>
                        <input type="hidden" name="recommendationId" value={item.id} />
                        <input type="hidden" name="status" value="rejected" />
                        <SubmitButton type="submit" size="xs" variant="outline">Reject</SubmitButton>
                      </form>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Naming conflicts</CardTitle>
          <CardDescription>Provisional names awaiting administrator review.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {data.suggestions.filter((item) => item.status === "pending").length === 0 ? (
            <p className="text-muted-foreground">No pending naming conflicts.</p>
          ) : (
            data.suggestions
              .filter((item) => item.status === "pending")
              .map((item) => (
                <div key={item.id} className="space-y-2 rounded-md border px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">
                      {item.suggested_name} <span className="font-mono text-xs text-muted-foreground">{item.hex}</span>
                    </p>
                    <Badge variant="secondary">{item.confidence ?? "Low"}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {item.naming_source ?? "generated"} · {item.status}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { status: "approved", label: "Approve" },
                      { status: "rejected", label: "Reject" },
                      { status: "deferred", label: "Defer" },
                    ].map((action) => (
                      <form key={action.status} action={reviewNamingSuggestion}>
                        <input type="hidden" name="suggestionId" value={item.id} />
                        <input type="hidden" name="status" value={action.status} />
                        <SubmitButton type="submit" size="xs" variant={action.status === "approved" ? "default" : "outline"}>
                          {action.label}
                        </SubmitButton>
                      </form>
                    ))}
                  </div>
                </div>
              ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Intelligence settings</CardTitle>
          <CardDescription>Consensus thresholds and reference dataset version.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updateNamingSettings} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="consensus-min">Minimum projects</label>
              <Input id="consensus-min" name="consensusMinProjects" type="number" min={1} max={100}
                defaultValue={data.settings?.consensus_min_projects ?? 3} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="consensus-agreement">Required agreement (0–1)</label>
              <Input id="consensus-agreement" name="consensusAgreement" type="number" step="0.05" min={0} max={1}
                defaultValue={data.settings?.consensus_agreement ?? 0.75} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="auto-approve">Auto-approve high confidence</label>
              <NativeSelect id="auto-approve" name="autoApproveHigh"
                defaultValue={data.settings?.auto_approve_high ? "true" : "false"}>
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="dataset-version">Reference dataset</label>
              <Input id="dataset-version" name="referenceDatasetVersion"
                defaultValue={data.settings?.reference_dataset_version ?? "color-name-list@14.86.0"} />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton type="submit" size="sm">Save settings</SubmitButton>
            </div>
          </form>
          <div className="mt-3 text-xs text-muted-foreground">
            {data.dataset.map((entry) => (
              <p key={entry.version}>{entry.version} · {entry.entry_count} entries</p>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Retention and trash</CardTitle>
          <CardDescription>Recovery window and revision retention policy.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updateRetentionSettings} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="trash-days">Trash recovery days</label>
              <Input id="trash-days" name="trashDays" type="number" min={1} max={365}
                defaultValue={data.retention?.trash_days ?? 30} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="max-revisions">Maximum revisions</label>
              <Input id="max-revisions" name="maxRevisions" type="number" min={10} max={1000}
                defaultValue={data.retention?.max_revisions ?? 100} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="revision-days">Keep all revisions from last N days</label>
              <Input id="revision-days" name="revisionDays" type="number" min={1} max={3650}
                defaultValue={data.retention?.revision_days ?? 90} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="protect-recent">Always protect most recent</label>
              <Input id="protect-recent" name="protectRecent" type="number" min={0} max={100}
                defaultValue={data.retention?.protect_recent ?? 10} />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground" htmlFor="protect-initial">Protect initial revision</label>
              <NativeSelect id="protect-initial" name="protectInitial"
                defaultValue={data.retention?.protect_initial ? "true" : "false"}>
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </NativeSelect>
            </div>
            <div className="flex items-end">
              <SubmitButton type="submit" size="sm">Save retention policy</SubmitButton>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Naming audit history</CardTitle>
          <CardDescription>Administrative changes to canonical colors and naming policy.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {data.audit.length === 0 ? (
            <p className="text-muted-foreground">No naming changes recorded.</p>
          ) : (
            data.audit.map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
                <div>
                  <p className="font-medium">{entry.action}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.hex ?? "global"}
                    {entry.previous_name ? ` · ${entry.previous_name} → ${entry.new_name ?? ""}` : ""}
                    {!entry.previous_name && entry.new_name ? ` · ${entry.new_name}` : ""}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground" data-tabular>
                  {new Date(entry.created_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
