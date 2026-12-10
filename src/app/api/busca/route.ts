import { NextResponse } from "next/server";
import { permite, podeArea } from "@/lib/permissoes";
import { usuarioAtual } from "@/server/auth";
import { query } from "@/server/db";
import { idsEntidades } from "@/server/entidades";

export const dynamic = "force-dynamic";
type R = { tipo: string; titulo: string; detalhe?: string; href: string };

/** Busca global do cabeçalho: cada tipo de registro só aparece para quem pode vê-lo (e só das entidades dele). */
export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ resultados: [] });
  const like = `%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
  const out: R[] = [];
  const tarefas: Promise<void>[] = [];
  if (podeArea(u.perfil, "financeiro") && permite(u.perfil, "fin.titulos", "ver"))
    tarefas.push((async () => {
      const ents = await idsEntidades(u);
      if (!ents.length) return;
      const r = await query<{ id: string; numero: string; tipo: string; descricao: string; parceiro: string }>(
        `SELECT t.id, t.numero, t.tipo, t.descricao, p.nome parceiro FROM fin_titulos t JOIN parceiros p ON p.id = t.parceiro_id
         WHERE t.entidade_id = ANY($1::uuid[]) AND (t.numero ILIKE $2 OR t.descricao ILIKE $2 OR p.nome ILIKE $2 OR t.documento ILIKE $2)
         ORDER BY t.criado_em DESC LIMIT 6`,
        [ents, like],
      );
      for (const t of r) out.push({ tipo: t.tipo === "pagar" ? "A pagar" : "A receber", titulo: `${t.numero} · ${t.parceiro}`, detalhe: t.descricao, href: `/financeiro/titulos/${t.id}` });
    })());
  if (permite(u.perfil, "cad.parceiros", "ver"))
    tarefas.push((async () => {
      const r = await query<{ id: string; nome: string; cidade: string | null }>(
        "SELECT id, nome, cidade FROM parceiros WHERE ativo AND (nome ILIKE $1 OR nome_fantasia ILIKE $1 OR documento LIKE $1) ORDER BY lower(nome) LIMIT 5",
        [like],
      );
      for (const p of r) out.push({ tipo: "Parceiro", titulo: p.nome, detalhe: p.cidade ?? undefined, href: `/financeiro/parceiros/${p.id}` });
    })());
  if (podeArea(u.perfil, "elenco"))
    tarefas.push((async () => {
      const r = await query<{ nome: string; posicao: string | null }>("SELECT nome, posicao FROM squad WHERE nome ILIKE $1 ORDER BY nome LIMIT 5", [like]).catch(() => []);
      for (const a of r) out.push({ tipo: "Elenco", titulo: a.nome, detalhe: a.posicao ?? undefined, href: `/elenco?q=${encodeURIComponent(a.nome)}` });
    })());
  if (podeArea(u.perfil, "scouting"))
    tarefas.push((async () => {
      const r = await query<{ id: string; name: string; team: string }>(
        `SELECT DISTINCT ON (p.player_key) p.id, p.name, p.team FROM scout_players p WHERE p.name ILIKE $1 ORDER BY p.player_key, p.minutes DESC LIMIT 5`,
        [like],
      ).catch(() => []);
      for (const a of r) out.push({ tipo: "Scouting", titulo: a.name, detalhe: a.team, href: `/scouting/atleta/${a.id}` });
    })());
  await Promise.all(tarefas);
  return NextResponse.json({ resultados: out }, { headers: { "Cache-Control": "private, no-store" } });
}
