/**
 * Montagem do elenco: estimativa de custo mensal por posição (sem nomes). Regras puras, usadas pela tela, pelo PDF e
 * pelos testes. Valores em centavos nas somas para não acumular erro.
 */
/** x,y: campo deitado (ataque para a direita, PDF e desktop); mx,my: campo em pé no celular (ataque para cima). */
export const POSICOES = [
  { id: "GOL", nome: "Goleiro", setor: "Goleiros", x: 6, y: 50, mx: 50, my: 91 },
  { id: "LD", nome: "Lateral direito", setor: "Laterais", x: 36, y: 88, mx: 87, my: 72 },
  { id: "ZD", nome: "Zagueiro destro", setor: "Zagueiros", x: 25, y: 66, mx: 62, my: 72 },
  { id: "ZE", nome: "Zagueiro canhoto", setor: "Zagueiros", x: 25, y: 34, mx: 38, my: 72 },
  { id: "LE", nome: "Lateral esquerdo", setor: "Laterais", x: 36, y: 12, mx: 13, my: 72 },
  { id: "VOL1", nome: "Primeiro volante", setor: "Volantes", x: 45, y: 66, mx: 68, my: 52 },
  { id: "VOL2", nome: "Segundo volante", setor: "Volantes", x: 45, y: 34, mx: 32, my: 52 },
  { id: "ED", nome: "Extrema destro", setor: "Extremas", x: 70, y: 88, mx: 85, my: 26 },
  { id: "MEI", nome: "Meia", setor: "Meia", x: 65, y: 50, mx: 50, my: 34 },
  { id: "EE", nome: "Extrema canhoto", setor: "Extremas", x: 70, y: 12, mx: 15, my: 26 },
  { id: "CA", nome: "Centroavante", setor: "Centroavante", x: 89, y: 50, mx: 50, my: 9 },
] as const;
export type Posicao = (typeof POSICOES)[number]["id"];
export const SETORES = ["Goleiros", "Laterais", "Zagueiros", "Volantes", "Meia", "Extremas", "Centroavante"] as const;
export const PAPEIS = { titular: "Titular", reserva: "Reserva", terceiro: "Terceiro", base: "Base" } as const;
export type Papel = keyof typeof PAPEIS;
export const posicao = (id: string) => POSICOES.find((p) => p.id === id);
export const ehPosicao = (v: unknown): v is Posicao => typeof v === "string" && POSICOES.some((p) => p.id === v);

export type Vaga = { posicao: Posicao; papel: Papel; ordem: number; salario: number; moradia: number; comissao: number; observacao?: string | null };

const c = (v: number) => Math.round((Number(v) || 0) * 100);
const r = (centavos: number) => centavos / 100;
export const custoVaga = (v: Pick<Vaga, "salario" | "moradia" | "comissao">) => r(c(v.salario) + c(v.moradia) + c(v.comissao));

/** Base: uma vaga por posição (como na planilha), na ordem 9. */
export const ORDEM_BASE = 9;

/** Próximo papel e ordem ao acrescentar uma vaga de elenco na posição (titular, reserva, terceiro, depois reservas). */
export function proximaVaga(vagas: Vaga[], pos: Posicao): Pick<Vaga, "papel" | "ordem"> {
  const ordens = vagas.filter((v) => v.posicao === pos && v.papel !== "base").map((v) => v.ordem);
  if (ordens.length >= ORDEM_BASE - 1) throw new Error("Limite de vagas na posição.");
  const ordem = ordens.length ? Math.max(...ordens) + 1 : 1;
  return { papel: ordem === 1 ? "titular" : ordem === 2 ? "reserva" : ordem === 3 ? "terceiro" : "reserva", ordem };
}

export type Resumo = {
  total: number; salario: number; moradia: number; comissao: number; atletas: number; semValor: number; media: number;
  base: { total: number; atletas: number };
  porPosicao: { id: Posicao; nome: string; setor: string; total: number; titular: number; elenco: number; vagas: Vaga[] }[];
  porSetor: { setor: string; total: number; atletas: number; pct: number }[];
  maiorPosicao: { nome: string; total: number } | null;
  titulares: number;
};

/**
 * Resumo do cenário. Atletas de base entram à parte (não somam ao elenco profissional), como na planilha.
 * "semValor" conta vagas previstas ainda sem valor (ex.: reserva do zagueiro canhoto).
 */
export function resumir(vagas: Vaga[]): Resumo {
  const prof = vagas.filter((v) => v.papel !== "base");
  const base = vagas.filter((v) => v.papel === "base");
  const soma = (xs: Vaga[], k: "salario" | "moradia" | "comissao") => r(xs.reduce((a, v) => a + c(v[k]), 0));
  const tot = (xs: Vaga[]) => r(xs.reduce((a, v) => a + c(custoVaga(v)), 0));
  const total = tot(prof);
  const porPosicao = POSICOES.map((p) => {
    const vs = prof.filter((v) => v.posicao === p.id).sort((a, b) => a.ordem - b.ordem);
    return { id: p.id, nome: p.nome, setor: p.setor, total: tot(vs), titular: tot(vs.filter((v) => v.papel === "titular")), elenco: vs.length, vagas: vs };
  });
  const porSetor = SETORES.map((s) => {
    const ps = porPosicao.filter((p) => p.setor === s);
    const t = r(ps.reduce((a, p) => a + c(p.total), 0));
    return { setor: s, total: t, atletas: ps.reduce((a, p) => a + p.elenco, 0), pct: total ? Math.round((t / total) * 1000) / 10 : 0 };
  });
  const comValor = prof.filter((v) => custoVaga(v) > 0).length;
  const maior = [...porPosicao].sort((a, b) => b.total - a.total)[0];
  return {
    total, salario: soma(prof, "salario"), moradia: soma(prof, "moradia"), comissao: soma(prof, "comissao"),
    atletas: prof.length, semValor: prof.filter((v) => custoVaga(v) === 0).length,
    media: comValor ? Math.round((total / comValor) * 100) / 100 : 0,
    base: { total: tot(base), atletas: base.length },
    porPosicao, porSetor, maiorPosicao: maior && maior.total > 0 ? { nome: maior.nome, total: maior.total } : null,
    titulares: tot(prof.filter((v) => v.papel === "titular")),
  };
}

/** Confere o cenário antes de gravar. Devolve a primeira mensagem de erro ou null. */
export function conferirVagas(vagas: Vaga[]): string | null {
  if (vagas.length > 120) return "Cenário grande demais (máximo de 120 vagas).";
  const vistos = new Set<string>();
  for (const v of vagas) {
    if (!ehPosicao(v.posicao)) return "Posição inválida.";
    if (!(v.papel in PAPEIS)) return "Papel inválido.";
    if ((v.papel === "base") !== (v.ordem === ORDEM_BASE) || !Number.isInteger(v.ordem) || v.ordem < 1 || v.ordem > ORDEM_BASE) return `${posicao(v.posicao)!.nome}: ordem da vaga inválida.`;
    const k = `${v.posicao}|${v.ordem}`;
    if (vistos.has(k)) return `${posicao(v.posicao)!.nome}: vaga repetida.`;
    vistos.add(k);
    for (const campo of ["salario", "moradia", "comissao"] as const) {
      const x = Number(v[campo]);
      if (!Number.isFinite(x) || x < 0) return `${posicao(v.posicao)!.nome}: valor inválido em ${campo}.`;
      if (x > 5_000_000) return `${posicao(v.posicao)!.nome}: valor alto demais.`;
    }
  }
  for (const p of POSICOES) if (!vagas.some((v) => v.posicao === p.id && v.papel === "titular")) return `${p.nome}: falta a vaga de titular.`;
  return null;
}
