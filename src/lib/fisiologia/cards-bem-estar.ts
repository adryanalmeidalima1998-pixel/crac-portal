import type { LinhaDia } from "@/server/fisiologia/bemestar";
import { DOMINIOS_CRAC, descricaoDominioCrac, CORES_PRONTIDAO } from "./formulario-crac";
import { FAIXAS } from "./regras";

export type AbaBemEstar = "pre" | "pos" | "dor";
export type FiltroPre = "todos" | "respondidos" | "sem-pre" | "apto" | "atencao" | "critico";
export type ContextoCard = { atleta_id: number; posicao: string | null; tem_foto: boolean; gps_sessoes: number };
export type OcorrenciaDor = { atleta_id: number; momento: "pre" | "pos"; intensidade: number | null; locais: string[] };

export function abaBemEstar(aba: string | undefined, status: string | undefined, detalhe: boolean): AbaBemEstar {
  if (aba === "dor" && detalhe) return "dor";
  if (aba === "pos" || (!aba && status === "pos")) return "pos";
  return "pre";
}

export function filtroPre(status: string | undefined, hoje: boolean): FiltroPre {
  if (status === "sem-pre") return hoje ? status : "todos";
  if (status === "respondidos" || status === "apto" || status === "atencao" || status === "critico") return status;
  return "todos";
}

export function filtrarPre(linhas: LinhaDia[], filtro: FiltroPre, elegiveis: Set<number>) {
  return linhas.filter(l => filtro === "todos" || (filtro === "respondidos" && l.pre !== null)
    || (filtro === "sem-pre" && !l.pre && elegiveis.has(l.atleta_id)) || l.pre?.faixa === filtro);
}

export function estadoPre(l: LinhaDia) {
  const faixa = l.pre?.faixa;
  return { tom: faixa ?? "neutro", label: faixa ? FAIXAS[faixa] : l.pre ? "Pré incompleto" : "Sem resposta" };
}

export function ordenarPre(linhas: LinhaDia[]) {
  const prioridade = (l: LinhaDia) => l.pre?.faixa === "critico" ? 0 : l.pre?.faixa === "atencao" ? 1 : l.pre?.faixa === "apto" ? 2 : l.pre ? 3 : 4;
  return [...linhas].sort((a,b) => prioridade(a) - prioridade(b) || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function metricasPre(pre: NonNullable<LinhaDia["pre"]>) {
  if (pre.crac) return DOMINIOS_CRAC.map(([key, label]) => ({ label, valor: pre.crac![key], max: 5, unidade: "/5", descricao: descricaoDominioCrac(key, pre.crac![key]), cor: CORES_PRONTIDAO[(pre.crac![key] ?? 0)-1] }));
  return [
    { label: "Sono", valor: pre.sono, max: 10, unidade: "/10" },
    { label: "Horas de sono", valor: pre.horas_sono, max: 9, unidade: " h" },
    { label: "Recuperação", valor: pre.recuperacao, max: 10, unidade: "/10" },
  ];
}

function locaisLegado(local: string | null) {
  return local?.trim() && !/^(?:0(?:\s*[-–:].*)?|sem dor|nenhum[ao]?|não|nao)$/i.test(local.trim()) ? [local.trim()] : [];
}

/** O formulário atual informa presença e regiões, porém não mede intensidade. Nunca converta Sim/Não em /10. */
export function ocorrenciasDor(linhas: LinhaDia[], detalhe: boolean): OcorrenciaDor[] {
  if (!detalhe) return [];
  const ocorrencias: OcorrenciaDor[] = [];
  for (const l of linhas) {
    if (l.pre?.crac) {
      if (l.pre.crac.temDor === true) ocorrencias.push({ atleta_id: l.atleta_id, momento: "pre", intensidade: null, locais: l.pre.crac.locais });
    } else if (l.pre) {
      const locais = locaisLegado(l.pre.dor_local);
      if ((l.pre.dor ?? 0) > 0 || (l.pre.dor === null && locais.length)) ocorrencias.push({ atleta_id: l.atleta_id, momento: "pre", intensidade: l.pre.dor, locais });
    }
    if (l.pos) {
      const locais = locaisLegado(l.pos.dor_local);
      if ((l.pos.dor ?? 0) > 0 || (l.pos.dor === null && locais.length)) ocorrencias.push({ atleta_id: l.atleta_id, momento: "pos", intensidade: l.pos.dor, locais });
    }
  }
  // Intensidade conhecida >= 4 primeiro, depois relatos sem intensidade, depois os demais.
  const ordem = (o: OcorrenciaDor) => o.intensidade === null ? 1 : o.intensidade >= 4 ? 0 : 2;
  return ocorrencias.sort((a,b) => ordem(a) - ordem(b) || (b.intensidade ?? 0) - (a.intensidade ?? 0));
}

export function agruparRegioes(ocorrencias: OcorrenciaDor[]) {
  const contagem = new Map<string, Set<number>>();
  for (const o of ocorrencias) for (const local of new Set(o.locais)) {
    const ids = contagem.get(local) ?? new Set<number>();
    ids.add(o.atleta_id);
    contagem.set(local, ids);
  }
  return [...contagem].map(([local, ids]) => ({ local, total: ids.size })).sort((a,b) => b.total-a.total || a.local.localeCompare(b.local,"pt-BR"));
}
