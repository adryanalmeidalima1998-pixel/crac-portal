import "server-only";
import { z } from "zod";
import { CAMPOS } from "@/lib/finance/importacao";
import { transaction } from "../db";
import { registrar, type Usuario } from "../auth";

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const txt = (max: number) => z.string().trim().max(max).nullable();

const Lancamento = z.object({
  linha: z.number().int().positive(),
  tipo: z.enum(["receita", "despesa"]),
  descricao: z.string().trim().min(1).max(300),
  categoria: txt(120),
  grupo: txt(120),
  centro_custo: txt(120),
  conta: txt(120),
  contraparte: txt(200),
  documento: txt(80),
  competencia: data,
  vencimento: data.nullable(),
  pagamento: data.nullable(),
  valor: z.number().positive().max(999_999_999),
  situacao: z.enum(["previsto", "realizado", "cancelado"]),
  observacoes: txt(500),
});

export const Importacao = z.object({
  arquivo: z.string().trim().min(1).max(200),
  aba: z.string().max(120).nullable(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  linhasLidas: z.number().int().nonnegative(),
  ignoradas: z.number().int().nonnegative(),
  mapeamento: z.object({
    colunas: z.record(z.enum(CAMPOS), z.number().int().nonnegative()),
    tipoPadrao: z.enum(["auto", "receita", "despesa"]),
    situacaoPadrao: z.enum(["realizado", "previsto"]),
  }),
  avisos: z.array(z.object({ linha: z.number(), motivo: z.string().max(200) })).max(2000),
  lancamentos: z.array(Lancamento).min(1).max(20000),
  forcar: z.boolean().default(false),
});
export type ImportacaoInput = z.input<typeof Importacao>;

export class DuplicadaError extends Error {}

/** Grava a planilha inteira numa transação. Repetir o mesmo arquivo exige confirmação. */
export async function gravarImportacao(u: Usuario, input: ImportacaoInput) {
  const imp = Importacao.parse(input);
  return transaction(async (c) => {
    if (!imp.forcar) {
      const dup = await c.query("SELECT criado_em FROM importacoes WHERE sha256 = $1 LIMIT 1", [imp.sha256]);
      if (dup.rowCount) throw new DuplicadaError("Esta mesma planilha já foi importada. Confirme se quer importar de novo.");
    }
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO importacoes (arquivo, aba, sha256, linhas_lidas, linhas_importadas, linhas_ignoradas, mapeamento, avisos, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [imp.arquivo, imp.aba, imp.sha256, imp.linhasLidas, imp.lancamentos.length, imp.ignoradas, JSON.stringify(imp.mapeamento), JSON.stringify(imp.avisos), u.id],
    );
    const importacaoId = rows[0].id;

    // Cadastros novos (categoria, centro de custo, conta) são criados pelo nome.
    const cats = new Map<string, { nome: string; tipo: string; grupo: string | null }>();
    for (const l of imp.lancamentos) if (l.categoria) cats.set(`${l.tipo}|${l.categoria.toLowerCase()}`, { nome: l.categoria, tipo: l.tipo, grupo: l.grupo });
    const nomes = (k: "centro_custo" | "conta") => [...new Set(imp.lancamentos.map((l) => l[k]).filter((x): x is string => !!x))];
    if (cats.size) {
      const lista = [...cats.values()];
      await c.query(
        `INSERT INTO categorias (nome, tipo, grupo) SELECT * FROM unnest($1::text[], $2::text[], $3::text[])
         ON CONFLICT (nome, tipo) DO UPDATE SET grupo = COALESCE(categorias.grupo, EXCLUDED.grupo)`,
        [lista.map((x) => x.nome), lista.map((x) => x.tipo), lista.map((x) => x.grupo)],
      );
    }
    const centros = nomes("centro_custo");
    if (centros.length) await c.query("INSERT INTO centros_custo (nome) SELECT unnest($1::text[]) ON CONFLICT (nome) DO NOTHING", [centros]);
    const contas = nomes("conta");
    if (contas.length) await c.query("INSERT INTO contas (nome) SELECT unnest($1::text[]) ON CONFLICT (nome) DO NOTHING", [contas]);

    // Inserção em blocos, ligando cada lançamento aos cadastros pelo nome (sem diferenciar maiúsculas).
    for (let i = 0; i < imp.lancamentos.length; i += 2000) {
      const b = imp.lancamentos.slice(i, i + 2000);
      const col = <K extends keyof (typeof b)[number]>(k: K) => b.map((l) => l[k]);
      await c.query(
        `INSERT INTO lancamentos (tipo, descricao, categoria_id, centro_custo_id, conta_id, contraparte, documento, competencia, vencimento, pagamento, valor, situacao, observacoes, importacao_id, criado_por)
         SELECT x.tipo, x.descricao,
           (SELECT id FROM categorias k WHERE lower(k.nome) = lower(x.categoria) AND k.tipo = x.tipo LIMIT 1),
           (SELECT id FROM centros_custo k WHERE lower(k.nome) = lower(x.centro) LIMIT 1),
           (SELECT id FROM contas k WHERE lower(k.nome) = lower(x.conta) LIMIT 1),
           x.contraparte, x.documento, x.competencia, x.vencimento, x.pagamento, x.valor, x.situacao, x.observacoes, $14, $15
         FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::date[], $9::date[], $10::date[], $11::numeric[], $12::text[], $13::text[])
           AS x(tipo, descricao, categoria, centro, conta, contraparte, documento, competencia, vencimento, pagamento, valor, situacao, observacoes)`,
        [
          col("tipo"), col("descricao"), col("categoria"), col("centro_custo"), col("conta"), col("contraparte"), col("documento"),
          col("competencia"), col("vencimento"), col("pagamento"), col("valor"), col("situacao"), col("observacoes"),
          importacaoId, u.id,
        ],
      );
    }
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'importacao.criada', $2, $3)", [
      u.id,
      importacaoId,
      JSON.stringify({ arquivo: imp.arquivo, lancamentos: imp.lancamentos.length }),
    ]);
    return { id: importacaoId, lancamentos: imp.lancamentos.length };
  });
}

/** Apaga a importação e todos os lançamentos que vieram dela. */
export async function desfazerImportacao(u: Usuario, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Importação inválida.");
  const n = await transaction(async (c) => {
    const r = await c.query<{ arquivo: string }>("DELETE FROM importacoes WHERE id = $1 RETURNING arquivo", [id]);
    return r.rows[0]?.arquivo ?? null;
  });
  if (!n) throw new Error("Importação não encontrada.");
  await registrar(u.id, "importacao.desfeita", id, { arquivo: n });
}
