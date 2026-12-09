import { fail, json, q, requireCig, sql } from "@/cig/rel/server";

export const dynamic = "force-dynamic";

type Row = { id: number; nome: string; posicao: string | null; numero: number | null; pe_dominante: string | null; idade: number | null };

/** Elenco atual do CRAC (tela Elenco do portal): usado na comparação dos relatórios. */
export async function GET(request: Request) {
  try {
    const ctx = await requireCig(request);
    const rows = await q<Row>(
      ctx.tenant.id,
      sql`SELECT id, nome, posicao, numero, pe_dominante,
          CASE WHEN data_nascimento IS NULL THEN NULL ELSE date_part('year', age(data_nascimento))::int END AS idade
        FROM squad WHERE ativo IS NOT FALSE ORDER BY posicao NULLS LAST, numero NULLS LAST, nome`,
    );
    return json({
      players: rows.map((r) => ({
        id: String(r.id), nome: r.nome, clube: "CRAC", idade: r.idade, posicao: r.posicao ?? "", pe_preferido: r.pe_dominante,
        observacoes: null, ordem: r.numero, tem_foto: false, tipo: "elenco", foto_src: "",
      })),
    });
  } catch (e) {
    return fail(e);
  }
}
