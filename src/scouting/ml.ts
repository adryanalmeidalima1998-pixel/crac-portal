import "server-only";

export type MlTrainResult = { ok: true; summary: string } | { ok: false; error: string };

/**
 * Pede ao serviço de ML do próprio clube (projeto crac-ml, pasta ml/) para retreinar os
 * perfis de estilo. A importação nunca depende disso: se o serviço falhar, a base continua
 * válida e a tela mostra o erro.
 */
export async function triggerScoutingTraining(trigger: string, tenantId?: string): Promise<MlTrainResult> {
  const url = process.env.CRAC_ML_URL;
  const token = process.env.CRAC_ML_TOKEN;
  if (!url || !token) return { ok: false, error: "serviço de ML não configurado neste ambiente" };
  try {
    const query = new URLSearchParams({ trigger });
    if (tenantId) query.set("tenant_id", tenantId);
    const res = await fetch(`${url.replace(/\/$/, "")}/v1/scouting/train?${query}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(120_000),
      cache: "no-store",
    });
    if (res.status === 409) return { ok: false, error: "Já existe um treino em andamento para esta base." };
    if (res.status === 422) return { ok: false, error: "A base precisa de mais atletas com minutagem e percentis válidos por posição." };
    if (!res.ok) return { ok: false, error: `serviço de ML respondeu ${res.status}` };
    const body = (await res.json()) as { players?: number; seconds?: number; groups?: Record<string, { trained: boolean; k?: number }> };
    const trained = Object.entries(body.groups ?? {}).filter(([, g]) => g.trained);
    return { ok: true, summary: `${body.players ?? 0} atletas classificados, ${trained.length} posições com modelo, em ${body.seconds ?? "?"}s` };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.name === "TimeoutError" ? "serviço de ML demorou mais de 2 minutos" : "não consegui falar com o serviço de ML" };
  }
}
