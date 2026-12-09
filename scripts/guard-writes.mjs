/**
 * Refuse to run mutating demo/RLS scripts against an unintended project.
 * The linked `.env.local` often points at production, so an explicit allowlist
 * and opt-in are required before any service-role writes or fixture DDL.
 */
export function assertAllowedProject(url, { destructive = false } = {}) {
  let ref;
  try {
    ref = new URL(url).hostname.split(".")[0];
  } catch {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is not a valid URL.");
  }

  const allowed = (process.env.DEMO_PROJECT_REF ?? "").trim();
  if (!allowed) {
    throw new Error(
      `Refusing to target ${ref}: set DEMO_PROJECT_REF in .env.local to a disposable test project ref.`,
    );
  }
  if (ref !== allowed) {
    throw new Error(`Refusing to target ${ref}: writes are only allowed for ${allowed}.`);
  }
  if (destructive && process.env.ALLOW_DESTRUCTIVE_WRITES !== "1") {
    throw new Error(
      "Refusing to write: set ALLOW_DESTRUCTIVE_WRITES=1 after confirming the target is disposable.",
    );
  }
  return ref;
}
