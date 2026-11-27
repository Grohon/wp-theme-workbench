import "server-only";
import pg from "pg";

export type UserSession = {
  id: string;
  createdAt: string;
  lastActiveAt: string | null;
  userAgent: string | null;
  ip: string | null;
  isCurrent: boolean;
};

/** Reads auth.sessions directly; the Data API does not expose the auth schema. */
export async function listUserSessions(
  userId: string,
  currentSessionId: string | null,
): Promise<UserSession[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const password = process.env.SUPABASE_DB_PASSWORD;
  if (!url || !password) return [];

  const ref = new URL(url).hostname.split(".")[0];
  const region = process.env.SUPABASE_DB_REGION || "eu-central-1";
  const connectionString = `postgresql://postgres.${ref}:${encodeURIComponent(password)}@aws-0-${region}.pooler.supabase.com:5432/postgres`;

  const client = new pg.Client({
    connectionString,
    // Local dev often sits behind a TLS-inspecting proxy. Production verifies.
    ssl: { rejectUnauthorized: process.env.NODE_ENV === "production" },
    connectionTimeoutMillis: 10_000,
  });

  try {
    await client.connect();
    const result = await client.query<{
      id: string;
      created_at: string;
      updated_at: string | null;
      user_agent: string | null;
      ip: string | null;
    }>(
      `select id, created_at, updated_at, user_agent, ip::text
       from auth.sessions
       where user_id = $1
       order by created_at desc
       limit 20`,
      [userId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      lastActiveAt: row.updated_at,
      userAgent: row.user_agent,
      ip: row.ip,
      isCurrent: row.id === currentSessionId,
    }));
  } finally {
    await client.end();
  }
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
