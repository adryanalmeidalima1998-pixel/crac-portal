import "server-only";
import { listarTemporadas, temporadaAtual } from "../configuracao";
import { hojeBR, resolverPeriodo } from "@/lib/periodo";

type Filtros = { temporada?: string; mes?: string; de?: string; ate?: string };

const anoDe = (valor?: string) =>
  valor && /^(20\d{2}|2100)(-\d{2}(-\d{2})?)?$/.test(valor) ? Number(valor.slice(0, 4)) : undefined;

/** Financeiro usa o ano da competência, inclusive para importar as planilhas anteriores. */
export async function temporadaFinanceira(sp: Filtros = {}) {
  const temporadas = await listarTemporadas();
  const atual = temporadas.find((t) => t.atual)?.ano ?? await temporadaAtual();
  const ano = anoDe(sp.temporada) ?? anoDe(sp.mes) ?? anoDe(sp.de) ?? atual;
  const anos = [...new Set([atual, ano, ...temporadas.map((t) => t.ano)])].sort((a, b) => b - a);
  const inicio = `${ano}-01-01`, fim = `${ano}-12-31`;
  const escolhido = resolverPeriodo({ de: sp.de, ate: sp.ate });
  const de = escolhido.de < inicio ? inicio : escolhido.de;
  const ate = escolhido.ate > fim ? fim : escolhido.ate;
  const periodo = escolhido.id === "personalizado" && de <= ate
    ? { id: escolhido.id, de, ate }
    : { id: "ano" as const, de: inicio, ate: fim };
  const hoje = hojeBR();
  return { ano, atual, anos, inicio, fim, periodo, mesPadrao: hoje.a === ano ? hoje.iso.slice(0, 7) : `${ano}-01` };
}
