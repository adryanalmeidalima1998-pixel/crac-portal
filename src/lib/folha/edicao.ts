/**
 * Regras de cálculo de uma linha da folha lançada no portal. O portal é a
 * fonte da verdade: quem lança informa as partes e o portal fecha as contas.
 */
import { lerValor } from "../finance/importacao";
import { COMPONENTES, GRUPOS, type Componente, type Grupo } from "./planilha";

export type LinhaEntrada = {
  grupo: string;
  funcao: string;
  nome: string;
  remuneracao: string;
  desconto: string;
  antecipacao: string;
  a_pagar: string;
  trct: string;
  multa_fgts: string;
  contrato: string;
  observacao: string;
  componentes: Partial<Record<Componente, string>>;
};

export type LinhaCalculada = {
  grupo: Grupo;
  funcao: string | null;
  nome: string | null;
  remuneracao: number | null;
  componentes: Partial<Record<Componente, number>>;
  desconto: number | null;
  antecipacao: number | null;
  aPagar: number | null;
  trct: number | null;
  multaFgts: number | null;
  contrato: string | null;
  observacao: string | null;
  /** O que o portal calculou sozinho, para mostrar a quem lançou. */
  calculado: ("remuneracao" | "aPagar")[];
  /** Remuneração menos a soma das partes (0 quando fecha ou sem composição). */
  diferencaComposicao: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const texto = (s: string | undefined, max: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  return t || null;
};

/** Converte o formulário em linha pronta para gravar, ou devolve o erro em português. */
export function calcularLinha(e: LinhaEntrada): { ok: true; linha: LinhaCalculada } | { ok: false; erro: string } {
  if (!GRUPOS.includes(e.grupo as Grupo)) return { ok: false, erro: "Escolha o grupo da linha." };
  const valor = (campo: string, rotulo: string) => {
    if (!campo.trim()) return { v: null as number | null };
    const v = lerValor(campo);
    if (v === null) return { erro: `Valor inválido em "${rotulo}".` };
    if (v < 0) return { erro: `"${rotulo}" não pode ser negativo.` };
    return { v };
  };

  const componentes: Partial<Record<Componente, number>> = {};
  for (const k of Object.keys(COMPONENTES) as Componente[]) {
    const r = valor(e.componentes[k] ?? "", COMPONENTES[k]);
    if ("erro" in r) return { ok: false, erro: r.erro! };
    if (r.v) componentes[k] = r.v;
  }
  const campos = {
    remuneracao: valor(e.remuneracao, "Remuneração"),
    desconto: valor(e.desconto, "Desconto"),
    antecipacao: valor(e.antecipacao, "Antecipação"),
    aPagar: valor(e.a_pagar, "A pagar"),
    trct: valor(e.trct, "TRCT"),
    multaFgts: valor(e.multa_fgts, "Multa do FGTS"),
  };
  for (const r of Object.values(campos)) if ("erro" in r) return { ok: false, erro: r.erro! };
  const v = Object.fromEntries(Object.entries(campos).map(([k, r]) => [k, (r as { v: number | null }).v])) as Record<keyof typeof campos, number | null>;

  const calculado: LinhaCalculada["calculado"] = [];
  const somaComp = r2(Object.values(componentes).reduce((a, x) => a + (x ?? 0), 0));
  let remuneracao = v.remuneracao;
  // Sem remuneração informada, ela é a soma das partes. Com as duas, vale a
  // remuneração (na folha do clube o CLT entra líquido nas partes) e a
  // diferença fica registrada para conferência.
  if (remuneracao === null && somaComp > 0) {
    remuneracao = somaComp;
    calculado.push("remuneracao");
  }
  if (!e.funcao.trim() && !e.nome.trim()) return { ok: false, erro: "Informe a função ou o nome." };
  if (remuneracao === null && v.trct === null && v.multaFgts === null) return { ok: false, erro: "Informe a remuneração (ou a composição)." };

  const descontos = (v.desconto ?? 0) + (v.antecipacao ?? 0);
  if (remuneracao !== null && descontos > remuneracao) return { ok: false, erro: "Desconto e antecipação somam mais que a remuneração." };
  let aPagar = v.aPagar;
  if (aPagar === null && remuneracao !== null) {
    aPagar = r2(remuneracao - descontos);
    calculado.push("aPagar");
  }

  return {
    ok: true,
    linha: {
      grupo: e.grupo as Grupo,
      funcao: texto(e.funcao, 200),
      nome: texto(e.nome, 200),
      remuneracao,
      componentes,
      desconto: v.desconto,
      antecipacao: v.antecipacao,
      aPagar,
      trct: v.trct,
      multaFgts: v.multaFgts,
      contrato: texto(e.contrato, 200),
      observacao: texto(e.observacao, 500),
      calculado,
      diferencaComposicao: somaComp > 0 && remuneracao !== null ? r2(remuneracao - somaComp) : 0,
    },
  };
}

/** Diferença entre a remuneração e a soma das partes de uma linha já gravada. */
export function diferencaComposicao(remuneracao: number | null, componentes: Record<string, number>) {
  const soma = Object.values(componentes).reduce((a, x) => a + (x ?? 0), 0);
  if (!soma || remuneracao === null) return 0;
  return r2(remuneracao - soma);
}

/** Próxima competência (AAAA-MM) depois de outra. */
export function proximoMes(ym: string) {
  const [a, m] = ym.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}
