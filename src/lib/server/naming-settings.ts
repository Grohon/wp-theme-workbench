import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

export type ConsensusRules = { minProjects: number; agreement: number };

export const DEFAULT_CONSENSUS_RULES: ConsensusRules = { minProjects: 3, agreement: 0.75 };

/** Reads administrator-managed naming thresholds with safe defaults. */
export async function getConsensusRules(): Promise<ConsensusRules> {
  const service = createServiceClient();
  const { data } = await service
    .from("color_naming_settings")
    .select("consensus_min_projects, consensus_agreement")
    .eq("id", true)
    .maybeSingle();
  if (!data) return DEFAULT_CONSENSUS_RULES;
  return {
    minProjects: data.consensus_min_projects ?? DEFAULT_CONSENSUS_RULES.minProjects,
    agreement: Number(data.consensus_agreement ?? DEFAULT_CONSENSUS_RULES.agreement),
  };
}
