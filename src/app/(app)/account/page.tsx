import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { updateProfile } from "@/lib/actions/account";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "My Account" };
export const instant = false;

export default async function AccountPage() {
  const user = await requireUser();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">My Account</h1>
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
              <select
                id="avatarPreference"
                name="avatarPreference"
                defaultValue="initials"
                className="h-8 rounded-md border bg-background px-2 text-sm"
              >
                <option value="initials">Initials</option>
                <option value="gravatar">Gravatar</option>
                <option value="upload">Uploaded</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit">Save profile</Button>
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
            <CardTitle>Sessions and deletion</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Active session management and account deletion are planned for a later step.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
