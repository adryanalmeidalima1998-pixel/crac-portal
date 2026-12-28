import { sugestoesBoletim } from "./identidade-boletim";
import Papa from "papaparse";
import { normName } from "@/lib/fisiologia/nomes";

const colunas = ["Atualizado em", "Atleta", "Posição", "Situação", "Lesão", "Lado", "Data da lesão",
  "Dias de afastamento", "Fase da reabilitação", "Previsão de retorno", "Restrição", "Revisar em"];
function invalido(): never { throw new Error("Boletim de fisioterapia inválido."); }

function dataBR(s: string) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (!m) return invalido();
  const iso = m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  const d = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== iso) return invalido();
  return iso;
}

function carimbo(s: string) {
  const hora = /^(\S+?)(?:,?\s+([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?)?$/.exec(s);
  if (!hora) return invalido();
  return dataBR(hora[1]) + (hora[2] ? "T" + hora[2].padStart(2,"0") + ":" + hora[3] + ":" + (hora[4] ?? "00") : "");
}

function situacao(s: string): "disponivel" | "restrito" | "acompanhamento" | "conferir" {
  switch (normName(s)) {
    case "DISPONIVEL": return "disponivel";
    case "LESIONADO OU EM REABILITACAO":
    case "EM REABILITACAO":
    case "LESIONADO":
    case "INDISPONIVEL": return "acompanhamento";
    case "TREINA COM RESTRICAO":
    case "COM RESTRICAO":
    case "RESTRITO": return "restrito";
    default: return "conferir";
  }
}

// Instantâneo do elenco. Nunca transforma linhas em atendimentos ou altas.
export function lerBoletim(csv: string) {
  const p = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), { delimiter: ",", skipEmptyLines: "greedy" });
  const [cab, ...linhas] = p.data;
  if (p.errors.length || !cab || !linhas.length || linhas.length > 500) return invalido();
  const nomes = cab.map(normName);
  const indices = colunas.map(c => nomes.indexOf(normName(c)));
  if (indices.includes(-1) || new Set(nomes).size !== nomes.length) return invalido();
  const colunaId = nomes.indexOf("ID DO ATLETA");
  return linhas.map(l => {
    if (l.length !== cab.length || l.some(x => x.length > 2000)) return invalido();
    const [em, nome, posicao, status, lesao, lado, inicio, dias, fase, previsao, restricao, revisar] =
      indices.map(i => l[i].trim());
    if (!normName(nome)) return invalido();
    const atualizado = carimbo(em);
    const estado = situacao(status);
    const retorno = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(previsao) ? dataBR(previsao) : null;
    const desde = inicio ? dataBR(inicio) : null;
    const diasCalculados = desde ? (Date.parse(atualizado.slice(0,10)) - Date.parse(desde)) / 86400000 : null;
    const revisarData = (diasCalculados !== null && (diasCalculados > 365 || diasCalculados < 0)) ||
      (!!dias && (!/^\d+$/.test(dias) || Number(dias) > 365 || (diasCalculados !== null && Number(dias) !== diasCalculados)));
    // Campo opcional. Valor malformado é divergência, nunca equivale à ausência de ID.
    const id = l[colunaId]?.trim();
    const idPortal = !id ? null : /^[1-9]\d{0,9}$/.test(id) ? Number(id) : -1;
    return { nome, idPortal, atualizado, estado: estado === "disponivel" && restricao ? "conferir" as const : estado,
      retorno, clinica: { posicao, status, lesao, lado, inicio, dias, fase, previsao, restricao, revisar, revisarData } };
  });
}
export type Registro = ReturnType<typeof lerBoletim>[number];
export type AtletaBoletim = { id: number; nome: string; posicao: string | null; civil?: string | null; aliases?: string[] };

export function cruzarBoletim(registros: Registro[], elenco: AtletaBoletim[], clinico: boolean,
  mostrarOrigem = clinico, confirmados = new Map<string, number>()) {
  const indice = new Map<string, AtletaBoletim | null>();
  for (const a of elenco) {
    for (const k of new Set([a.nome, a.civil, ...(a.aliases ?? [])].map(normName).filter(Boolean))) {
      indice.set(k, indice.has(k) ? null : a);
    }
  }
  const nomes = new Set<string>(), duplicados = new Set<string>();
  const usados = new Set<number>(), conflitos = new Set<number>();
  const sugestoes = sugestoesBoletim(registros, elenco);
  const ids = new Set<number>(), idsDuplicados = new Set<number>();
  for (const r of registros) if (r.idPortal !== null) {
    if (ids.has(r.idPortal)) idsDuplicados.add(r.idPortal);
    ids.add(r.idPortal);
  }
  const itens = registros.map(r => {
    const k = normName(r.nome);
    if (nomes.has(k)) duplicados.add(k);
    nomes.add(k);
    const escolhido = confirmados.get(k);
    const exato = indice.get(k), sugestao = sugestoes.get(k);
    let a = escolhido ? elenco.find(x => x.id === escolhido) : exato;
    // O ID da origem precisa de uma segunda evidência. Nenhuma mudança silenciosa de vínculo.
    if (r.idPortal !== null) {
      if (!escolhido && !indice.has(k)) a = sugestao;
      if (a?.id !== r.idPortal || idsDuplicados.has(r.idPortal)) a = null;
    }
    if (escolhido && exato && exato.id !== escolhido) {
      conflitos.add(escolhido);
      a = null;
    }
    if (a && usados.has(a.id)) conflitos.add(a.id);
    if (a) usados.add(a.id);
    return { r, k, a };
  });
  const pendentes = new Set<string>(), ligados = new Set<number>();
  const atletas = itens.flatMap(({r,k,a}) => {
    // Uma linha sem identidade confirmada pertence ao boletim, nunca ao prontuário.
    if (duplicados.has(k)) { pendentes.add(k); return []; }
    const alvo = a && !conflitos.has(a.id) ? a : null;
    if (!alvo) {
      pendentes.add(k);
      if (!mostrarOrigem) return [];
    } else ligados.add(alvo.id);
    return [{ id: alvo?.id ?? null, nome: alvo?.nome ?? r.nome, posicao: alvo?.posicao ?? null,
      estado: r.estado, retorno: r.retorno, atualizado: r.atualizado, clinica: clinico ? r.clinica : null }];
  });
  const indicacoes = clinico ? itens.flatMap(({r,k}) => {
    const a = sugestoes.get(k);
    return a && pendentes.has(k) && !duplicados.has(k) && !usados.has(a.id) && !confirmados.get(k)
      && !indice.has(k) && r.idPortal === null ? [{nome:r.nome, id:a.id}] : [];
  }) : [];
  return { atletas, indicacoes, pendencias: pendentes.size, duplicados: duplicados.size,
    nomesPendentes: clinico ? itens.filter(i=>pendentes.has(i.k) && !duplicados.has(i.k)).map(i=>i.r.nome) : [],
    semInforme: elenco.length - ligados.size };
}
