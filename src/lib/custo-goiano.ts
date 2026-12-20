import { z } from "zod";
const dinheiro = z.number().int().min(0).max(99999999999);
const qtd = z.number().int().min(0).max(5000);
const resumo = z
  .object({
    salarios: dinheiro,
    moradia: dinheiro,
    comissoes: dinheiro,
    total: dinheiro,
  })
  .strict()
  .refine(
    (d) => d.salarios + d.moradia + d.comissoes === d.total,
    "Os componentes do PDF não fecham.",
  );
export const origemFolha = z
  .object({
    data: z.iso.date(),
    atletas: dinheiro,
    funcionarios: dinheiro,
    global: dinheiro,
    nAtletas: qtd,
    nPessoal: qtd,
    nPendentes: qtd,
    nPdf: qtd,
    linhas: resumo,
    impresso: resumo,
    planilha: z.string().regex(/^[0-9a-f]{64}$/),
    documento: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict()
  .refine(
    (o) => o.atletas + o.funcionarios === o.global,
    "O global da folha diverge das remunerações.",
  );
export type Origem = z.infer<typeof origemFolha>;
export const modelo = z
  .object({
    origem: origemFolha,
    inicio: z.enum(["2026-12", "2027-01", "2027-02", "2027-03"]),
    duracao: z.number().int().min(1).max(9),
    baseAssociacao: dinheiro.nullable(),
    baseSaf: dinheiro.nullable(),
    adicional: dinheiro.nullable(),
    operacao: dinheiro.nullable(),
    comissaoDezembro: dinheiro.nullable(),
    cobertura: dinheiro.nullable(),
    percentualA: z.number().int().min(0).max(10000),
    percentualS: z.number().int().min(0).max(10000),
    nota: z.string().trim().max(280),
  })
  .strict()
  .superRefine((d, c) => {
    if ((d.baseAssociacao ?? 0) + (d.baseSaf ?? 0) > d.origem.global)
      c.addIssue({
        code: "custom",
        message:
          "As bases registradas superam a folha direta. Confira se algum valor foi repetido.",
      });
    if (d.inicio !== "2026-12" && d.comissaoDezembro !== null)
      c.addIssue({
        code: "custom",
        message: "Comissões de negociação só pertencem a dezembro.",
      });
  });
export type Modelo = z.infer<typeof modelo>;
export function inicial(origem: Origem): Modelo {
  return {
    origem,
    inicio: "2027-01",
    duracao: 3,
    baseAssociacao: null,
    baseSaf: null,
    adicional: null,
    operacao: null,
    comissaoDezembro: null,
    cobertura: null,
    percentualA: 6000,
    percentualS: 3900,
    nota: "",
  };
}
// Os percentuais são hipóteses da planilha em centésimos de ponto percentual.
export function encargo(base: number, pontos: number) {
  if (
    !dinheiro.safeParse(base).success ||
    !Number.isInteger(pontos) ||
    pontos < 0 ||
    pontos > 10000
  )
    throw Error("Confira base e percentual.");
  return Math.floor((base * pontos + 5000) / 10000);
}
export function projetar(dados: Modelo, referencia: number) {
  const d = modelo.parse(dados);
  const encargos =
    d.baseAssociacao === null || d.baseSaf === null
      ? null
      : encargo(d.baseAssociacao, d.percentualA) +
        encargo(d.baseSaf, d.percentualS);
  const meses = Array.from({ length: d.duracao }, (_, i) => {
    const periodo = new Date(
      Date.UTC(
        Number(d.inicio.slice(0, 4)),
        Number(d.inicio.slice(-2)) - 1 + i,
        1,
      ),
    )
      .toISOString()
      .slice(0, 7);
    const comissoes = periodo === "2026-12" ? d.comissaoDezembro : 0;
    const direto = d.origem.global;
    const total =
      direto +
      (encargos ?? 0) +
      (d.adicional ?? 0) +
      (d.operacao ?? 0) +
      (comissoes ?? 0);
    return { periodo, direto, comissoes, encargos, total };
  });
  const completo =
    encargos !== null &&
    d.operacao !== null &&
    d.adicional !== null &&
    meses.every((m) => m.comissoes !== null);
  const total = meses.reduce((t, m) => t + m.total, 0);
  return {
    meses,
    completo,
    total,
    direto: d.origem.global * d.duracao,
    encargos: encargos === null ? null : encargos * d.duracao,
    diferenca: referencia - total,
    meta:
      completo && d.cobertura !== null
        ? Math.max(0, total - d.cobertura)
        : null,
  };
}
export function proposta(
  base: number,
  taxa: number,
  outros: number,
  unico: number,
  meses: number,
) {
  if (
    ![base, outros, unico].every((n) => dinheiro.safeParse(n).success) ||
    !Number.isInteger(meses) ||
    meses < 1 ||
    meses > 60
  )
    throw Error("Confira os valores e a duração.");
  const encargos = encargo(base, taxa);
  const mensal = base + outros + encargos;
  return { mensal, encargos, total: mensal * meses + unico };
}

// Compara uma contratação nova com os meses do cenário, sem persistir dados individuais.
export function impacto(
  c: ReturnType<typeof projetar>,
  d: Modelo,
  oferta: ReturnType<typeof proposta>,
  meses: number,
) {
  const parcela = oferta.total - oferta.mensal * meses;
  const custo = parcela + oferta.mensal * Math.min(c.meses.length, meses);
  return {
    custo,
    total: c.total + custo,
    diferenca: c.diferenca - custo,
    meta:
      c.meta === null || d.cobertura === null
        ? null
        : Math.max(0, c.total + custo - d.cobertura),
  };
}
