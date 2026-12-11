import { NextResponse } from "next/server";
import { permite, podeArea } from "@/lib/permissoes";
import { usuarioAtual } from "@/server/auth";
import { query } from "@/server/db";
import { idsEntidades } from "@/server/entidades";
import { minhasEquipes } from "@/server/futebol/elenco";
import { hrefFichaAtleta } from "@/lib/futebol/ficha-atleta";
import { listarRequisicoes } from "@/server/compras/requisicoes";
import { listarPedidos } from "@/server/compras/pedidos";
import { listarContratos } from "@/server/juridico/contratos";
import { funil } from "@/server/comercial/crm";
import { listarItens } from "@/server/estoque";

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
  const futebol = permite(u.perfil, "fut.futebol", "ver");
  const setorComElenco = permite(u.perfil, "sau.saude", "fisiologia") || permite(u.perfil, "nut.nutricao", "individual") || permite(u.perfil, "est.estoque", "ver");
  if (futebol || setorComElenco)
    tarefas.push((async () => {
      const eqs = futebol ? (await minhasEquipes(u)).map((e) => e.id) : null;
      const r = await query<{ id: number; nome: string; posicao: string | null; equipe: string | null }>(
        `SELECT s.id, s.nome, s.posicao, CASE WHEN $1::uuid[] IS NOT NULL THEN e.nome END equipe
         FROM squad s LEFT JOIN fut_vinculos v ON v.atleta_id = s.id AND v.fim IS NULL LEFT JOIN fut_equipes e ON e.id = v.equipe_id
         WHERE (($1::uuid[] IS NULL AND COALESCE(s.ativo, true)) OR v.equipe_id = ANY($1::uuid[])) AND s.nome ILIKE $2
         ORDER BY s.nome LIMIT 5`, [eqs, like]).catch(() => []);
      for (const a of r) out.push({ tipo: "Atleta", titulo: a.nome, detalhe: [a.posicao, a.equipe].filter(Boolean).join(" · "), href: hrefFichaAtleta(a.id) });
    })());
  // Compras, contratos, comercial e estoque: as mesmas consultas das listas (mesmo escopo, mesmas entidades).
  if (permite(u.perfil, "cmp.requisicoes", "solicitar"))
    tarefas.push((async () => {
      const r = await listarRequisicoes(u, { escopo: permite(u.perfil, "cmp.requisicoes", "ver_todas") ? "todas" : "minhas", q }).catch(() => []);
      for (const x of r.slice(0, 5)) out.push({ tipo: "Requisição", titulo: `${x.numero} · ${x.area}`, detalhe: x.solicitante, href: `/compras/requisicoes/${x.id}` });
    })());
  if (podeArea(u.perfil, "compras") && permite(u.perfil, "cmp.pedidos", "ver_todas"))
    tarefas.push((async () => {
      const r = await listarPedidos(u, { escopo: "todos", q }).catch(() => []);
      for (const x of r.slice(0, 5)) out.push({ tipo: "Pedido", titulo: `${x.numero} · ${x.fornecedor}`, href: `/compras/pedidos/${x.id}` });
    })());
  if (podeArea(u.perfil, "juridico"))
    tarefas.push((async () => {
      const r = await listarContratos(u, { q }).catch(() => []);
      for (const x of r.slice(0, 5)) out.push({ tipo: x.especie === "aditivo" ? "Aditivo" : "Contrato", titulo: `${x.numero} · ${x.parte ?? x.tipo}`, detalhe: x.objeto.slice(0, 80), href: `/juridico/contratos/${x.id}` });
    })());
  if (permite(u.perfil, "com.crm", "ver"))
    tarefas.push((async () => {
      const r = await funil(u, { temporada: null, q }).catch(() => []);
      for (const x of r.slice(0, 5)) out.push({ tipo: "Oportunidade", titulo: `${x.numero} · ${x.parceiro}`, detalhe: [x.cota, x.temporada].filter(Boolean).join(" · "), href: `/comercial/oportunidades/${x.id}` });
    })());
  if (podeArea(u.perfil, "estoque") && permite(u.perfil, "est.estoque", "ver"))
    tarefas.push((async () => {
      const r = await listarItens({ q }).catch(() => []);
      for (const x of r.slice(0, 5)) out.push({ tipo: "Item de estoque", titulo: `${x.codigo} · ${x.descricao}`, detalhe: `${x.disponivel.toLocaleString("pt-BR")} ${x.unidade} disponível`, href: `/estoque/itens?q=${encodeURIComponent(x.codigo)}` });
    })());
  if (podeArea(u.perfil, "scouting"))
    tarefas.push((async () => {
      const r = await query<{ id: string; name: string; team: string }>(
        `SELECT DISTINCT ON (p.player_key) p.id, p.name, p.team FROM scout_players p WHERE p.name ILIKE $1 ORDER BY p.player_key, p.minutes DESC LIMIT 5`,
        [like],
      ).catch(() => []);
      for (const a of r) out.push({ tipo: "Scouting", titulo: a.name, detalhe: a.team, href: `/scouting/atleta/${a.id}` });
    })());
  if (permite(u.perfil, "pat.patrimonio", "ver"))
    tarefas.push((async () => {
      const ents = await idsEntidades(u);
      if (!ents.length) return;
      const [im, bens, om] = await Promise.all([
        query<{ id: string; codigo: string; nome: string; cidade: string | null }>(
          "SELECT id, codigo, nome, cidade FROM pat_imoveis WHERE entidade_id = ANY($1::uuid[]) AND (nome ILIKE $2 OR codigo ILIKE $2 OR COALESCE(endereco,'') ILIKE $2 OR COALESCE(matricula,'') ILIKE $2) ORDER BY nome LIMIT 5", [ents, like]),
        query<{ id: string; codigo: string; descricao: string; plaqueta: string | null }>(
          "SELECT id, codigo, descricao, plaqueta FROM pat_bens WHERE entidade_id = ANY($1::uuid[]) AND (descricao ILIKE $2 OR codigo ILIKE $2 OR COALESCE(plaqueta,'') ILIKE $2 OR COALESCE(numero_serie,'') ILIKE $2) ORDER BY descricao LIMIT 5", [ents, like]),
        query<{ id: string; numero: string; titulo: string }>(
          "SELECT id, numero, titulo FROM pat_manutencoes WHERE entidade_id = ANY($1::uuid[]) AND (numero ILIKE $2 OR titulo ILIKE $2) ORDER BY criado_em DESC LIMIT 5", [ents, like]),
      ]);
      for (const i of im) out.push({ tipo: "Imóvel", titulo: `${i.codigo} · ${i.nome}`, detalhe: i.cidade ?? undefined, href: `/patrimonio/imoveis/${i.id}` });
      for (const b of bens) out.push({ tipo: "Bem", titulo: `${b.codigo} · ${b.descricao}`, detalhe: b.plaqueta ? `plaqueta ${b.plaqueta}` : undefined, href: `/patrimonio/bens/${b.id}` });
      for (const m of om) out.push({ tipo: "Manutenção", titulo: `${m.numero} · ${m.titulo}`, href: `/patrimonio/manutencoes/${m.id}` });
    })());
  await Promise.all(tarefas);
  return NextResponse.json({ resultados: out }, { headers: { "Cache-Control": "private, no-store" } });
}
