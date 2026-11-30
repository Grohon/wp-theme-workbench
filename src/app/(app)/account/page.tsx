import { SubmitButton } from "@/components/ui/submit-button";
import type { Metadata } from "next";
import { NativeSelect } from "@/components/ui/select-native";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  cancelAccountDeletion,
  confirmAccountDeletion,
  prepareAccountDeletion,
  signOutOtherSessions,
  updateProfile,
} from "@/lib/actions/account";
import { createClient } from "@/lib/supabase/server";
import { listUserSessions, sessionIdFromJwt } from "@/lib/server/sessions";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "My Account" };
export const instant = false;

export default async function AccountPage() {
  await connection();
  const user = await requireUser();
  const supabase = await createClient();
  const { data: sessionData } = await supabase.auth.getSession();
  const currentSessionId = sessionData.session
    ? sessionIdFromJwt(sessionData.session.access_token)
    : null;
  const sessions = await listUserSessions(user.id, currentSessionId);
  const { data: deletionState } = await supabase
    .from("account_deletion_state")
    .select("state, inventory, requested_at, error")
    .eq("user_id", user.id)
    .maybeSingle();
  const deletionPending = deletionState?.state === "deletion_pending";
  const inventory = (deletionState?.inventory ?? {}) as Record<string, number>;
  const inventoryLabels: Record<string, string> = {
    folders_owned: "Owned folders",
    folders_trashed: "Folders in trash",
    accepted_folder_memberships: "Shared folder memberships",
    pending_invitations: "Pending invitations",
    projects_created: "Projects",
    projects_trashed: "Projects in trash",
    notifications: "Notifications",
    revisions_authored: "Revisions authored",
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header>
        <h1>My Account</h1>
        <p className="text-muted-foreground">Profile, avatar, and security settings.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>{user.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updateProfile} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="firstName">First name</Label>
              <Input id="firstName" name="firstName" defaultValue={user.firstName} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last name</Label>
              <Input id="lastName" name="lastName" defaultValue={user.lastName} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="displayName">Display name</Label>
              <Input id="displayName" name="displayName" defaultValue={user.displayName ?? ""} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="avatarPreference">Avatar</Label>
              <NativeSelect
                id="avatarPreference"
                name="avatarPreference"
                defaultValue="initials"
              >
                <option value="initials">Initials</option>
                <option value="gravatar">Gravatar</option>
                <option value="upload">Uploaded</option>
              </NativeSelect>
            </div>
            <div className="sm:col-span-2">
              <SubmitButton type="submit">Save profile</SubmitButton>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <section>
          <h2 className="mb-3 text-lg font-medium">Password</h2>
          <ResetPasswordForm />
        </section>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Sessions</CardTitle>
            <CardDescription>
              Last sign-in:{" "}
              {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : "not recorded"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              {sessions.map((session) => (
                <div key={session.id} className="rounded-md border px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {new Date(session.createdAt).toLocaleString()}
                    </span>
                    {session.isCurrent ? <Badge variant="secondary">This device</Badge> : null}
                  </div>
                  <p className="mt-1 truncate text-muted-foreground" title={session.userAgent ?? ""}>
                    {session.userAgent || "Unknown device"}
                  </p>
                  <p className="text-muted-foreground">{session.ip || "IP unavailable"}</p>
                </div>
              ))}
              {sessions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No active sessions found.</p>
              ) : null}
            </div>
            <form action={signOutOtherSessions}>
              <SubmitButton type="submit" size="sm" variant="outline">
                Sign out other sessions
              </SubmitButton>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Delete account</CardTitle>
          <CardDescription>
            Deletion is a two-step process. First we freeze a list of your resources for review;
            nothing is deleted until you confirm again. Auth deletion cannot be undone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {deletionPending ? (
            <>
              <div className="space-y-2 rounded-md border px-3 py-2 text-sm">
                <p className="font-medium">Resources that will be affected</p>
                {Object.entries(inventoryLabels).map(([key, label]) => (
                  <p key={key} className="flex justify-between gap-3 text-muted-foreground">
                    <span>{label}</span>
                    <span data-tabular>{inventory[key] ?? 0}</span>
                  </p>
                ))}
                {deletionState?.error ? (
                  <p className="text-destructive">Last failure: {deletionState.error}</p>
                ) : null}
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <form action={confirmAccountDeletion} className="flex flex-1 flex-col gap-3 sm:flex-row">
                  <div className="flex-1 space-y-2">
                    <Label htmlFor="delete-final-confirmation">Type DELETE again to finalize</Label>
                    <Input
                      id="delete-final-confirmation"
                      name="confirmation"
                      placeholder="DELETE"
                      required
                    />
                  </div>
                  <div className="flex items-end">
                    <SubmitButton type="submit" variant="destructive">
                      Permanently delete account
                    </SubmitButton>
                  </div>
                </form>
                <form action={cancelAccountDeletion} className="flex items-end">
                  <SubmitButton type="submit" variant="outline">
                    Cancel deletion request
                  </SubmitButton>
                </form>
              </div>
            </>
          ) : (
            <form action={prepareAccountDeletion} className="flex flex-col gap-3 sm:flex-row">
              <div className="flex-1 space-y-2">
                <Label htmlFor="delete-confirmation">Type DELETE to review what will be removed</Label>
                <Input id="delete-confirmation" name="confirmation" placeholder="DELETE" required />
              </div>
              <div className="flex items-end">
                <SubmitButton type="submit" variant="destructive">
                  Review account deletion
                </SubmitButton>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
