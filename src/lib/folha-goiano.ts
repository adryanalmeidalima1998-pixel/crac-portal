import { type Plano, previsao, moedaCent } from "./previsao";
import { encargo } from "./custo-goiano";
type Linha = readonly unknown[];
export function totaisFolha(rows: readonly Linha[]) {
  const cel = (linha: number, coluna = 5) => rows[linha - 1]?.[coluna - 1];
  if (
    cel(2, 1) !== "ATLETAS" ||
    cel(39, 1) !== "FUNCIONÁRIOS" ||
    cel(62, 4) !== "GLOBAL" ||
    cel(1) !== "REMUNERAÇÃO"
  )
    throw Error("Use a aba original da Folha Geral 2027.");
  function cent(n: unknown) {
    if (
      typeof n !== "number" ||
      n < 0 ||
      !Number.isSafeInteger(Math.round(n * 100)) ||
      Math.abs(Math.round(n * 100) - n * 100) > 0.00001
    )
      throw Error(
        "Há valores sem identificação ou com mais de duas casas decimais.",
      );
    return Math.round(n * 100);
  }
  let pendentes = 0;
  function bloco(de: number, ate: number) {
    let n = 0,
      total = 0;
    for (let i = de; i < ate; i++) {
      const v = cel(i);
      if (v == null) {
        if (cel(i, 2)) pendentes++;
        continue;
      }
      if (!cel(i, 2))
        throw Error("Há remuneração sem identificação na linha " + i + ".");
      total += cent(v);
      n++;
    }
    if (!n || total !== cent(cel(ate)))
      throw Error("A soma das linhas diverge do subtotal em E" + ate + ".");
    return { n, total };
  }
  const atletas = bloco(3, 36),
    pessoal = bloco(40, 60),
    total = cent(cel(62));
  if (total !== atletas.total + pessoal.total || !total)
    throw Error("Confira o total global em E62.");
  const taxa = (i: number) => {
    const v = /^(\d{1,3})% SOBRE O SALÁRIO REGISTRADO$/.exec(String(cel(i, 4)));
    if (!v || Number(v[1]) > 100)
      throw Error("Confira a hipótese de encargos em D" + i + ".");
    return Number(v[1]) * 100;
  };
  return {
    atletas,
    pessoal,
    total,
    pendentes,
    associacao: taxa(65),
    saf: taxa(66),
  };
}
export type TotaisFolha = ReturnType<typeof totaisFolha>;
export function estimar(f: TotaisFolha, a: number | null, s: number | null) {
  if (
    [a, s].some((v) => v !== null && (!Number.isSafeInteger(v) || v < 0)) ||
    (a ?? 0) + (s ?? 0) > f.total
  )
    throw Error(
      "Confira as bases CLT. A soma não pode ultrapassar a folha mensal.",
    );
  return a === null || s === null
    ? null
    : encargo(a, f.associacao) + encargo(s, f.saf);
}
export function vincularFolha(
  p: Plano,
  f: TotaisFolha,
  data: string,
  a: number | null,
  s: number | null,
) {
  const encargos = estimar(f, a, s);
  const meses = ["2027-01", "2027-02", "2027-03"];
  if (p.meses.some((x) => meses.includes(x.periodo)))
    throw Error(
      "Há meses já preenchidos no trimestre. Revise os valores na projeção mensal.",
    );
  const criterio = [
    p.criterio,
    "Folha Geral 2027 · jan–mar · funcionários incluem equipe técnica. Sem comissões de negociação. " +
      f.pendentes +
      " valores pendentes." +
      (encargos !== null
        ? " Bases mensais (Associação / SAF) " +
          moedaCent(a!) +
          " / " +
          moedaCent(s!) +
          ". Taxas simuladas " +
          f.associacao / 100 +
          "% / " +
          f.saf / 100 +
          "%."
        : " Encargos pendentes."),
  ]
    .filter(Boolean)
    .join(" ");
  if (criterio.length > 400)
    throw Error("Reduza o texto dos critérios antes de importar.");
  return previsao.parse({
    ...p,
    folha: data,
    conferido: false,
    criterio,
    meses: [
      ...p.meses,
      ...meses.map((periodo) => ({
        periodo,
        atletas: f.atletas.total,
        comissao: f.pessoal.total,
        encargos,
        negociacoes: null,
        operacao: null,
      })),
    ].sort((a, b) => a.periodo.localeCompare(b.periodo)),
  });
}
