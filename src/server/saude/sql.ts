import "server-only";
import { NextResponse } from "next/server";
import { queryDatasTexto } from "../db";
import { editaSaude, registrar, usuarioAtual, veSaude, type Usuario } from "../auth";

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

/**
 * Protege uma rota da área de saúde: leitura para quem vê a área; gravação
 * (POST, PUT, DELETE) só para Saúde e performance e administrador. Grava na
 * auditoria quem alterou o quê.
 */
export function rotaSaude(fn: Handler, recurso: string): Handler {
  return async (req, ctx) => {
    const u: Usuario | null = await usuarioAtual();
    if (!u) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
    if (!veSaude(u)) return NextResponse.json({ error: "Sem acesso a esta área." }, { status: 403 });
    const escreve = req.method !== "GET" && req.method !== "HEAD";
    if (escreve && !editaSaude(u)) return NextResponse.json({ error: "Seu perfil é só de consulta." }, { status: 403 });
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
