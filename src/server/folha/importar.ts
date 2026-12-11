import "server-only";
import { z } from "zod";
import { GRUPOS } from "@/lib/folha/planilha";
import { transaction } from "../db";
import type { Usuario } from "../auth";
import { mesesProtegidos } from "./edicao";

const num = z.number().finite().nullable();
const Item = z.object({
  grupo: z.enum(GRUPOS),
  linha: z.number().int().positive(),
  ordem: z.number().int().positive(),
  nome: z.string().max(200).nullable(),
  funcao: z.string().max(200).nullable(),
  remuneracao: num, desconto: num, antecipacao: num, aPagar: num, trct: num, multaFgts: num,
  componentes: z.record(z.string().max(30), z.number().finite()),
  outros: z.record(z.string().max(60), z.number().finite()),
  contrato: z.string().max(200).nullable(),
  observacao: z.string().max(500).nullable(),
  foraDoTotal: z.boolean(),
});
const Mes = z.object({
  aba: z.string().max(60),
  mes: z.number().int().min(1).max(12),
  itens: z.array(Item).max(500),
  entradas: z.array(z.object({ linha: z.number().int(), descricao: z.string().max(200), valor: z.number().finite() })).max(100),
  totalPlanilha: num,
  conferencias: z.array(z.object({ grupo: z.enum(GRUPOS), coluna: z.string().max(80), linha: z.number().int(), planilha: z.number(), conferido: z.number() })).max(50),
  avisos: z.array(z.string().max(500)).max(50),
});
const ItemPlano = z.object({
  bloco: z.enum(["Prestadores permanentes", "Comissão técnica", "Elenco"]),
  linha: z.number().int(),
  funcao: z.string().max(200),
  salario: z.number().nonnegative(),
  insalubridadePct: z.number().min(0).max(100),
  quantidade: z.number().int().positive().max(100),
  bdiPct: z.number().min(0).max(200).nullable(),
  observacao: z.string().max(500).nullable(),
});
export const ImportacaoFolha = z.object({
  arquivo: z.string().trim().min(1).max(200),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  ano: z.number().int().min(2000).max(2100),
  meses: z.array(Mes).max(12),
  plano: z.array(ItemPlano).max(300).nullable(),
  bicho: z.array(z.object({ ordem: z.number().int(), jogo: z.string().max(120).nullable(), adversario: z.string().max(120).nullable(), local: z.string().max(60).nullable(), vitoria: num, empate: num })).max(100).nullable(),
  /** Todas as abas, como estão (valores). */
  abas: z.array(z.object({ nome: z.string().max(80), linhas: z.array(z.array(z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])).max(80)).max(3000) })).max(40),
});
export type ImportacaoFolhaInput = z.input<typeof ImportacaoFolha>;

/** Grava os meses (substituindo os mesmos meses já importados) e o estudo da temporada. */
export async function gravarFolha(u: Usuario, input: ImportacaoFolhaInput) {
  const d = ImportacaoFolha.parse(input);
  if (!d.meses.length && !d.plano?.length && !d.abas.length) throw new Error("Nada para importar.");
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext('folha.importacao'), $1)", [d.ano]);
    // Depois de importado, o mês é mantido no portal: a planilha não passa por cima
    // de mês fechado nem de mês criado aqui.
    const protegidos = await mesesProtegidos(c, d.meses.map((m) => `${d.ano}-${String(m.mes).padStart(2, "0")}`));
    if (protegidos.length)
      throw new Error(`Nada para importar: os meses ${protegidos.join(", ")} já são mantidos no portal (fechados ou lançados aqui). Tire essas abas ou reabra os meses.`);
    const itens = d.meses.reduce((a, m) => a + m.itens.length + m.entradas.length, 0) + (d.plano?.length ?? 0);
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO importacoes (arquivo, aba, sha256, linhas_lidas, linhas_importadas, linhas_ignoradas, mapeamento, avisos, criado_por)
       VALUES ($1, $2, $3, $4, $4, 0, $5, $6, $7) RETURNING id`,
      [
        d.arquivo, d.meses.map((m) => m.aba).join(", ").slice(0, 300) || "TEMPORADA", d.sha256, itens,
        JSON.stringify({ tipo: "folha", ano: d.ano, meses: d.meses.map((m) => m.mes), plano: !!d.plano?.length }),
        JSON.stringify(d.meses.flatMap((m) => m.avisos.map((motivo) => ({ linha: 0, motivo: `${m.aba}: ${motivo}` })))),
        u.id,
      ],
    );
    const impId = rows[0].id;
    for (const m of d.meses) {
      const competencia = `${d.ano}-${String(m.mes).padStart(2, "0")}-01`;
      await c.query("DELETE FROM folha_meses WHERE competencia = $1", [competencia]);
      const mes = await c.query<{ id: string }>(
        "INSERT INTO folha_meses (competencia, aba, total_planilha, avisos, conferencias, importacao_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [competencia, m.aba, m.totalPlanilha, JSON.stringify(m.avisos), JSON.stringify(m.conferencias), impId],
      );
      const mesId = mes.rows[0].id;
      if (m.itens.length) {
        const col = <K extends keyof (typeof m.itens)[number]>(k: K) => m.itens.map((x) => x[k]);
        await c.query(
          `INSERT INTO folha_itens (mes_id, grupo, linha, ordem, nome, funcao, remuneracao, componentes, desconto, antecipacao, a_pagar, trct, multa_fgts, outros, contrato, observacao, fora_do_total)
           SELECT $1, * FROM unnest($2::text[], $3::int[], $4::int[], $5::text[], $6::text[], $7::numeric[], $8::jsonb[], $9::numeric[], $10::numeric[], $11::numeric[], $12::numeric[], $13::numeric[], $14::jsonb[], $15::text[], $16::text[], $17::boolean[])`,
          [
            mesId, col("grupo"), col("linha"), col("ordem"), col("nome"), col("funcao"), col("remuneracao"),
            m.itens.map((x) => JSON.stringify(x.componentes)), col("desconto"), col("antecipacao"), col("aPagar"), col("trct"), col("multaFgts"),
            m.itens.map((x) => JSON.stringify(x.outros)), col("contrato"), col("observacao"), col("foraDoTotal"),
          ],
        );
      }
      if (m.entradas.length)
        await c.query(
          "INSERT INTO folha_entradas (mes_id, linha, descricao, valor) SELECT $1, * FROM unnest($2::int[], $3::text[], $4::numeric[])",
          [mesId, m.entradas.map((e) => e.linha), m.entradas.map((e) => e.descricao), m.entradas.map((e) => e.valor)],
        );
    }
    if (d.bicho?.length) {
      await c.query(`DELETE FROM plano_bicho p USING importacoes i
        WHERE p.importacao_id = i.id AND i.mapeamento->>'ano' = $1`, [String(d.ano)]);
      const b = d.bicho;
      await c.query(
        "INSERT INTO plano_bicho (ordem, jogo, adversario, local, vitoria, empate, importacao_id) SELECT *, $7 FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::numeric[], $6::numeric[])",
        [b.map((x) => x.ordem), b.map((x) => x.jogo), b.map((x) => x.adversario), b.map((x) => x.local), b.map((x) => x.vitoria), b.map((x) => x.empate), impId],
      );
    }
    for (const [i, a] of d.abas.entries())
      await c.query("INSERT INTO planilha_abas (importacao_id, ordem, nome, linhas) VALUES ($1,$2,$3,$4)", [impId, i, a.nome, JSON.stringify(a.linhas)]);
    if (d.plano?.length) {
      await c.query(`DELETE FROM plano_temporada p USING importacoes i
        WHERE p.importacao_id = i.id AND i.mapeamento->>'ano' = $1`, [String(d.ano)]);
      const p = d.plano;
      await c.query(
        `INSERT INTO plano_temporada (bloco, linha, funcao, salario, insalubridade_pct, quantidade, bdi_pct, observacao, importacao_id)
         SELECT *, $9 FROM unnest($1::text[], $2::int[], $3::text[], $4::numeric[], $5::numeric[], $6::int[], $7::numeric[], $8::text[])`,
        [p.map((x) => x.bloco), p.map((x) => x.linha), p.map((x) => x.funcao), p.map((x) => x.salario), p.map((x) => x.insalubridadePct), p.map((x) => x.quantidade), p.map((x) => x.bdiPct), p.map((x) => x.observacao), impId],
      );
    }
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'folha.importada', $2, $3)", [
      u.id, impId, JSON.stringify({ arquivo: d.arquivo, ano: d.ano, meses: d.meses.map((m) => m.mes) }),
    ]);
    return { id: impId, meses: d.meses.length, plano: d.plano?.length ?? 0, abas: d.abas.length };
  });
}
