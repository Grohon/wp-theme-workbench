import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

export async function logActivity(input: {
  actorId: string;
  projectId?: string | null;
  folderId?: string | null;
  eventType: string;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const service = createServiceClient();
  await service.from("activities").insert({
    actor_id: input.actorId,
    project_id: input.projectId ?? null,
    folder_id: input.folderId ?? null,
    event_type: input.eventType,
    summary: input.summary,
    metadata: input.metadata ?? {},
  });
}
