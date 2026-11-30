import "server-only";
import { createClient } from "@/lib/supabase/server";

export type UserSession = {
  id: string;
  createdAt: string;
  lastActiveAt: string | null;
  userAgent: string | null;
  ip: string | null;
  isCurrent: boolean;
};

/** Reads the authenticated user's own sessions through a scoped RPC. */
export async function listUserSessions(
  currentSessionId: string | null,
): Promise<UserSession[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_own_auth_sessions");
  if (error) throw new Error(error.message);

  return ((data ?? []) as Array<{
    id: string;
    created_at: string;
    updated_at: string | null;
    user_agent: string | null;
    ip: string | null;
  }>).map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    lastActiveAt: row.updated_at,
    userAgent: row.user_agent,
    ip: row.ip,
    isCurrent: row.id === currentSessionId,
  }));
}

export function sessionIdFromJwt(accessToken: string): string | null {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return null;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      session_id?: string;
    };
    return decoded.session_id ?? null;
  } catch {
    return null;
  }
}
