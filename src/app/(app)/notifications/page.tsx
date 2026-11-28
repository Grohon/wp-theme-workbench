import { SubmitButton } from "@/components/ui/submit-button";
import type { Metadata } from "next";
import { connection } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  markAllNotificationsRead,
  markNotificationRead,
  respondToFolderInvitation,
} from "@/lib/actions/notifications";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Notifications" };
export const instant = false;

function describe(type: string, payload: Record<string, unknown>): string {
  if (type === "folder_invitation") {
    return `You were invited to a folder as ${String(payload.role ?? "member")}`;
  }
  return type.replaceAll("_", " ");
}

export default async function NotificationsPage() {
  await connection();
  const user = await requireUser();
  const supabase = await createClient();
  const { data: notifications } = await supabase
    .from("notifications")
    .select("id, type, payload, read_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1>Notifications</h1>
          <p className="text-muted-foreground">Invitations, role changes, and security events.</p>
        </div>
        <form action={markAllNotificationsRead}>
          <SubmitButton type="submit" size="sm" variant="outline">Mark all read</SubmitButton>
        </form>
      </header>

      {!notifications || notifications.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notifications yet.</p>
      ) : (
        <div className="space-y-3">
          {notifications.map((notification) => {
            const payload = (notification.payload ?? {}) as Record<string, unknown>;
            const unread = notification.read_at === null;
            return (
              <Card key={notification.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">
                        {describe(notification.type, payload)}
                      </CardTitle>
                      <CardDescription>
                        {new Date(notification.created_at).toLocaleString()}
                      </CardDescription>
                    </div>
                    {unread ? <Badge>New</Badge> : null}
                  </div>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {notification.type === "folder_invitation" && unread && typeof payload.folderId === "string" ? (
                    <>
                      <form action={respondToFolderInvitation}>
                        <input type="hidden" name="folderId" value={payload.folderId} />
                        <input type="hidden" name="status" value="accepted" />
                        <SubmitButton type="submit" size="sm">Accept</SubmitButton>
                      </form>
                      <form action={respondToFolderInvitation}>
                        <input type="hidden" name="folderId" value={payload.folderId} />
                        <input type="hidden" name="status" value="declined" />
                        <SubmitButton type="submit" size="sm" variant="outline">Decline</SubmitButton>
                      </form>
                    </>
                  ) : null}
                  {unread ? (
                    <form action={markNotificationRead}>
                      <input type="hidden" name="id" value={notification.id} />
                      <SubmitButton type="submit" size="sm" variant="ghost">Mark read</SubmitButton>
                    </form>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
