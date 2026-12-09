"use server";

import type { FormState } from "@/scouting/ds/form";
import { triggerScoutingTraining } from "@/scouting/ml";
import { scoutContext } from "./queries";

export async function trainTenantProfiles(): Promise<FormState> {
  const { tenant } = await scoutContext("manage");
  const result = await triggerScoutingTraining("painel-cliente", tenant.id);
  return result.ok ? { redirectTo: "/scouting/mapa" } : { error: result.error };
}
