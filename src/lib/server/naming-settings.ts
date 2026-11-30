import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

export type ConsensusRules = {
  minProjects: number;
  agreement: number;
  autoApproveHigh: boolean;
};

export const DEFAULT_CONSENSUS_RULES: ConsensusRules = {
  minProjects: 3,
  agreement: 0.75,
  autoApproveHigh: true,
};

/** Reads administrator-managed naming thresholds with safe defaults. */
export async function getConsensusRules(): Promise<ConsensusRules> {
  const service = createServiceClient();
  const { data } = await service
    .from("color_naming_settings")
    .select("consensus_min_projects, consensus_agreement, auto_approve_high")
    .eq("id", true)
    .maybeSingle();
  if (!data) return DEFAULT_CONSENSUS_RULES;
  return {
    minProjects: data.consensus_min_projects ?? DEFAULT_CONSENSUS_RULES.minProjects,
    agreement: Number(data.consensus_agreement ?? DEFAULT_CONSENSUS_RULES.agreement),
    // The setting controls whether high-confidence consensus is approved
    // immediately or queued for administrator review.
    autoApproveHigh:
      typeof data.auto_approve_high === "boolean"
        ? data.auto_approve_high
        : DEFAULT_CONSENSUS_RULES.autoApproveHigh,
  };
}
