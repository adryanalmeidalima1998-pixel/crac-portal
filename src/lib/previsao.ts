import { z } from "zod";
const valor = z.number().int().min(0).max(999999999999);
export const mes = z
  .object({
    periodo: z.string().regex(/^202[678]-(0[1-9]|1[012])$/),
    atletas: valor.nullable(),
    comissao: valor.nullable(),
    encargos: valor.nullable(),
    negociacoes: valor.nullable(),
    operacao: valor.nullable(),
  })
  .strict();
export const previsao = z
  .object({
    referencia: valor.positive(),
    escopo: z.enum(["pendente", "folha", "competicao"]),
    criterio: z.string().trim().max(400),
    folha: z.union([z.literal(""), z.iso.date()]),
    meses: z.array(mes).max(24),
    conferido: z.boolean(),
    alerta: z.number().int().min(1).max(100).nullable(),
  })
  .strict()
  .superRefine((d, ctx) => {
    const falha = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (new Set(d.meses.map((m) => m.periodo)).size !== d.meses.length)
      falha("Cada mês só pode entrar uma vez.");
    if (d.escopo === "folha" && d.meses.some((m) => m.operacao != null))
      falha("Remova os custos de operação para comparar somente a folha.");
    if (d.conferido && !completo(d))
      falha(
        "Defina escopo, critério, data da folha e todos os custos mensais antes de conferir. Informe zero quando aplicável.",
      );
  });
export type Plano = z.infer<typeof previsao>;
export type Mes = z.infer<typeof mes>;
export type Revisao = {
  versao: number;
  dados: Plano;
  motivo: string;
  autor: string;
  data: string;
  entidade: string;
};
export const moedaCent = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function centavos(s: string) {
  const t = s.trim().replace(/^R\$\s*/, "");
  if (!t) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(t)) return NaN;
  const [a, b = ""] = t.replaceAll(".", "").split(",");
  return Number(a) * 100 + Number(b.padEnd(2, "0"));
}
function completo(p: Plano) {
  return (
    p.escopo !== "pendente" &&
    p.criterio.trim().length > 0 &&
    !!p.folha &&
    p.meses.length > 0 &&
    p.meses.every((m) =>
      [
        m.atletas,
        m.comissao,
        m.encargos,
        m.negociacoes,
        ...(p.escopo === "competicao" ? [m.operacao] : []),
      ].every((v) => v != null),
    )
  );
}
export function apurar(p: Plano) {
  const fixo = p.meses.reduce(
    (t, m) => t + (m.atletas ?? 0) + (m.comissao ?? 0) + (m.encargos ?? 0),
    0,
  );
  const negociado = p.meses.reduce((t, m) => t + (m.negociacoes ?? 0), 0);
  const outros =
    p.escopo === "competicao"
      ? p.meses.reduce((t, m) => t + (m.operacao ?? 0), 0)
      : 0;
  const total = fixo + negociado + outros;
  const margem = completo(p) && p.conferido ? p.referencia - total : null;
  return {
    fixo,
    negociado,
    outros,
    total,
    margem,
    alerta:
      margem != null &&
      p.alerta != null &&
      total * 100 >= p.referencia * p.alerta,
  };
}

// Somente totais. O formato fechado impede a entrada de colunas com dados pessoais.
export const cabecalho = "mes;atletas;comissao;encargos;negociacoes;operacao";
export function lerTotais(texto: string): Mes[] {
  const [titulo, ...linhas] = texto.trim().split(/\r?\n/);
  if (titulo !== cabecalho || !linhas.length || linhas.length > 24)
    throw Error("Use o modelo e informe de 1 a 24 meses.");
  const vistos = new Set<string>();
  return linhas
    .map((l, i) => {
      const [periodo, ...valores] = l.split(";");
      const [atletas, comissao, encargos, negociacoes, operacao] =
        valores.map(centavos);
      const resultado = mes.safeParse({
        periodo,
        atletas,
        comissao,
        encargos,
        negociacoes,
        operacao,
      });
      if (!resultado.success || valores.length !== 5 || vistos.has(periodo))
        throw Error(
          "Linha " +
            (i + 2) +
            " inválida. Confira mês, duplicidade e valores em reais.",
        );
      vistos.add(periodo);
      return resultado.data;
    })
    .sort((a, b) => a.periodo.localeCompare(b.periodo));
}
