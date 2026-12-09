import "server-only";

export type MlTrainResult = { ok: true; summary: string } | { ok: false; error: string };

/**
 * O retreino dos perfis de ML rodava num serviço externo. O portal do CRAC não depende de
 * serviço de fora: os perfis atuais vieram junto com a base e o retreino fica desligado.
 */
export async function triggerScoutingTraining(_trigger: string, _tenantId?: string): Promise<MlTrainResult> {
  return { ok: false, error: "Retreino de ML não está ligado no portal. Os perfis atuais continuam valendo." };
}
