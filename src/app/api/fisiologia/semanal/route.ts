import { NextResponse } from "next/server";
import { registrar, usuarioAtual } from "@/server/auth";
import { podeFis } from "@/server/fisiologia/comum";
import { semanalGps } from "@/server/fisiologia/gps";
import { inicioDaSemana, METRICAS } from "@/lib/fisiologia/regras";
import { hojeBR } from "@/lib/periodo";

export const dynamic = "force-dynamic";
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Exportação do acumulado (CSV com ponto e vírgula). Mesmas regras da tela: só as equipes visíveis ao usuário. */
export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (!podeFis(u, "fisiologia")) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  const sp = new URL(req.url).searchParams;
  const hoje = hojeBR().iso;
  const de = DIA.test(sp.get("de") ?? "") ? sp.get("de")! : inicioDaSemana(hoje);
  const ate = DIA.test(sp.get("ate") ?? "") ? sp.get("ate")! : hoje;
  const r = await semanalGps(u, { de, ate, equipe: sp.get("equipe"), goleiros: sp.get("goleiros") === "1" });
  const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1, useGrouping: false });
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const csv = "﻿" + [["Atleta", "Posição", "Sessões", ...METRICAS.map((m) => `${m.rotulo}${m.unidade ? ` (${m.unidade})` : ""}`)].join(";"),
    ...r.atletas.map((a) => [esc(a.nome), esc(a.posicao ?? ""), a.sessoes, ...METRICAS.map((m) => num(a[m.chave]))].join(";"))].join("\n");
  await registrar(u.id, "fisiologia.semanal.exportar", `${de}..${ate}`).catch(() => {});
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="acumulado-${de}-${ate}.csv"`, "Cache-Control": "no-store" } });
}
