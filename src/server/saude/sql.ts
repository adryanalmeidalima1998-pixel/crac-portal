import "server-only";
import { NextResponse } from "next/server";
import { queryDatasTexto } from "../db";
import { pode, registrar, usuarioAtual, type Area, type Usuario } from "../auth";

/**
 * `sql` no formato do @vercel/postgres (template com parâmetros e .query),
 * usado pelas rotas do departamento médico trazidas do sistema do Guarani.
 * Os valores viram parâmetros ($1, $2...): nunca são colados no texto.
 */
type Resultado = { rows: Record<string, any>[]; rowCount: number | null }; // eslint-disable-line @typescript-eslint/no-explicit-any
async function tag(strings: TemplateStringsArray, ...values: unknown[]): Promise<Resultado> {
  const text = strings.reduce((a, s, i) => a + s + (i < values.length ? `$${i + 1}` : ""), "");
  const r = await queryDatasTexto(text, values);
  return { rows: r.rows, rowCount: r.rowCount };
}
export const sql = Object.assign(tag, {
  query: async (text: string, params: unknown[] = []): Promise<Resultado> => {
    const r = await queryDatasTexto(text, params);
    return { rows: r.rows, rowCount: r.rowCount };
  },
});

type Handler = (req: Request, ctx: any) => Promise<Response>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Que módulos leem e gravam cada recurso das rotas de saúde. */
const REGRAS: Record<string, { ler: Area[]; editar: Area[] }> = {
  dm: { ler: ["dm"], editar: ["dm"] },
  historico: { ler: ["dm"], editar: ["dm"] },
  recuperacao: { ler: ["dm"], editar: ["dm"] },
  cmj: { ler: ["dm"], editar: ["dm"] },
  pcr: { ler: ["dm"], editar: ["dm"] },
  forca: { ler: ["dm"], editar: ["dm"] },
  // O DM escolhe atletas do elenco, mas só quem cuida do elenco cadastra.
  elenco: { ler: ["dm", "elenco"], editar: ["elenco"] },
  fotos: { ler: ["dm", "elenco"], editar: ["dm", "elenco"] },
  aliases: { ler: ["dm", "elenco"], editar: [] },
  // Ficha da fisio (restrições) e dor durante testes: clínico, só o DM.
  ficha: { ler: ["dm"], editar: ["dm"] },
};

/**
 * Protege uma rota de saúde. Quem não tem o módulo recebe 404 (a rota "não
 * existe" para ele); quem só consulta não grava. Gravações vão para a auditoria.
 */
export function rotaSaude(fn: Handler, recurso: string): Handler {
  const regra = REGRAS[recurso] ?? { ler: [], editar: [] };
  return async (req, ctx) => {
    const u: Usuario | null = await usuarioAtual();
    if (!u) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
    if (!regra.ler.some((a) => pode(u, a))) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
    const escreve = req.method !== "GET" && req.method !== "HEAD";
    if (escreve && !regra.editar.some((a) => pode(u, a, "editar"))) return NextResponse.json({ error: "Seu perfil é só de consulta." }, { status: 403 });
    const res = await fn(req, ctx);
    if (escreve && res.ok) {
      const url = new URL(req.url);
      await registrar(u.id, `saude.${recurso}.${req.method.toLowerCase()}`, url.pathname + url.search).catch(() => {});
    }
    return res;
  };
}

/** Registra o erro no servidor e devolve uma mensagem que pode ir para a tela. */
export function erroInterno(e: unknown) {
  console.error("[saude]", e);
  return "Não foi possível concluir. Tente de novo.";
}
