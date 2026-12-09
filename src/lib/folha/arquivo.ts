/** Leitura do arquivo da planilha do clube: detecção das abas e preparo para gravar. */
import { lerBicho, lerMes, lerTemporada, type Mes } from "./planilha";

export type Aba = { nome: string; linhas: unknown[][] };

/** Detecta a planilha de folha do clube: abas com o nome do mês e blocos de elenco/prestadores. */
export function detectarFolha(abas: Aba[]) {
  const meses = abas.map((a) => lerMes(a.nome, a.linhas)).filter((m): m is Mes => !!m && m.itens.length > 0);
  const temporada = abas.find((a) => a.nome.trim().toUpperCase() === "TEMPORADA");
  const plano = temporada ? lerTemporada(temporada.linhas) : null;
  const bichoAba = abas.find((a) => a.nome.trim().toUpperCase() === "BICHO");
  const bicho = bichoAba ? lerBicho(bichoAba.linhas) : [];
  return meses.length || plano ? { meses, plano, bicho } : null;
}

/** Valores das células prontos para gravar (datas viram AAAA-MM-DD; linhas vazias no fim saem). */
export function abasParaGravar(abas: Aba[]) {
  return abas.map((a) => {
    const linhas = a.linhas.slice(0, 3000).map((r) =>
      (r ?? []).slice(0, 80).map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : typeof c === "string" ? c.slice(0, 2000) : typeof c === "number" || typeof c === "boolean" ? c : null)),
    );
    while (linhas.length && linhas[linhas.length - 1].every((c) => c === null || c === "")) linhas.pop();
    return { nome: a.nome.trim().slice(0, 80), linhas };
  });
}
