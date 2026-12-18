import {idsEntidades} from "../entidades"
import "server-only";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { temporadaAtual } from "../configuracao";
import { permite } from "@/lib/permissoes";
import { conferirVagas, custoVaga, ehPosicao, ORDEM_BASE, resumir, type Papel, type Posicao, type Vaga } from "@/lib/futebol/montagem";

export class ErroMontagem extends Error {}
export const podeVerMontagem = (u: Usuario) => permite(u.perfil, "fut.futebol", "ver_montagem");
export const podeEditarMontagem = (u: Usuario) => permite(u.perfil, "fut.futebol", "montagem");
const exigir = (u: Usuario, editar: boolean) => {
  if (!(editar ? podeEditarMontagem(u) : podeVerMontagem(u))) throw new ErroMontagem(editar ? "Só o executivo de futebol e o administrador editam a montagem do elenco." : "Seu perfil não acessa a montagem do elenco.");
};
const auditar = (c: { query: (s: string, p: unknown[]) => Promise<unknown> }, u: Usuario, acao: string, alvo: string, detalhes: object) =>
  c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify({ origem: "portal", ...detalhes })]);

export type Montagem = {
  id: string; nome: string; temporada: number; formacao: string; meses: number | null; observacao: string | null; versao: number; arquivado: boolean;
  atualizado_em: string; atualizado_por: string | null; vagas: Vaga[];
};

export async function listarMontagens(u: Usuario) {
  exigir(u, false);
  const ms = await query<Omit<Montagem, "vagas"> & { vagas: Vaga[] }>(
    `SELECT m.id, m.nome, m.temporada, m.formacao, m.meses, m.observacao, m.versao, m.arquivado,
            to_char(m.atualizado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') atualizado_em, us.nome atualizado_por,
            COALESCE((SELECT json_agg(json_build_object('posicao', v.posicao, 'papel', v.papel, 'ordem', v.ordem, 'salario', v.salario::float, 'moradia', v.moradia::float,
              'comissao', v.comissao::float, 'observacao', v.observacao)) FROM fut_montagem_vagas v WHERE v.montagem_id = m.id), '[]') vagas
     FROM fut_montagens m LEFT JOIN usuarios us ON us.id = COALESCE(m.atualizado_por, m.criado_por)
     WHERE m.entidade_id IS NULL OR m.entidade_id=ANY($1::uuid[]) ORDER BY m.arquivado, m.temporada DESC, m.atualizado_em DESC`,[await idsEntidades(u)]);
  return ms.map((m) => ({ ...m, resumo: resumir(m.vagas) }));
}

export async function obterMontagem(u: Usuario, id: string): Promise<Montagem | null> {
  exigir(u, false);
  if (!z.string().uuid().safeParse(id).success) return null;
  const m = await one<Omit<Montagem, "vagas">>(
    `SELECT m.id, m.nome, m.temporada, m.formacao, m.meses, m.observacao, m.versao, m.arquivado,
            to_char(m.atualizado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') atualizado_em, us.nome atualizado_por
     FROM fut_montagens m LEFT JOIN usuarios us ON us.id = COALESCE(m.atualizado_por, m.criado_por) WHERE m.id = $1 AND (m.entidade_id IS NULL OR m.entidade_id=ANY($2::uuid[]))`, [id,await idsEntidades(u)]);
  if (!m) return null;
  const vagas = await query<Vaga>(
    `SELECT posicao, papel, ordem, salario::float salario, moradia::float moradia, comissao::float comissao, observacao
     FROM fut_montagem_vagas WHERE montagem_id = $1 ORDER BY posicao, ordem`, [id]);
  return { ...m, vagas };
}

const valor = z.coerce.number({ message: "Valor inválido." }).min(0, "Valor não pode ser negativo.").max(5_000_000, "Valor alto demais.");
export const MontagemEntrada = z.object({
  nome: z.string().trim().min(2, "Dê um nome ao cenário.").max(100),
  temporada: z.coerce.number().int().min(2000).max(2100),
  meses: z.union([z.literal(""), z.null(), z.coerce.number().int().min(1, "Meses entre 1 e 24.").max(24, "Meses entre 1 e 24.")]).transform((v) => (v === "" ? null : v)),
  observacao: z.string().trim().max(2000).optional().nullable().transform((v) => v || null),
  vagas: z.array(z.object({
    posicao: z.string().refine(ehPosicao, "Posição inválida.").transform((v) => v as Posicao),
    papel: z.enum(["titular", "reserva", "terceiro", "base"]).transform((v) => v as Papel),
    ordem: z.coerce.number().int(), salario: valor, moradia: valor, comissao: valor,
    observacao: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
  })).max(120),
});
export type MontagemEntrada = z.input<typeof MontagemEntrada>;

/**
 * Grava o cenário inteiro (dados e vagas). A versão evita que duas pessoas sobrescrevam uma à outra sem saber:
 * quem salvar com uma versão antiga recebe aviso para recarregar.
 */
export async function salvarMontagem(u: Usuario, id: string, versao: number, entrada: MontagemEntrada) {
  exigir(u, true);
  const d = MontagemEntrada.parse(entrada);
  const e = conferirVagas(d.vagas);
  if (e) throw new ErroMontagem(e);
  return transaction(async (c) => {
    const ant = (await c.query<{ versao: number; nome: string }>("SELECT versao, nome FROM fut_montagens WHERE id = $1 AND (entidade_id IS NULL OR entidade_id=ANY($2::uuid[])) FOR UPDATE", [id,await idsEntidades(u)])).rows[0];
    if (!ant) throw new ErroMontagem("Cenário não encontrado.");
    if (ant.versao !== versao) throw new ErroMontagem("Outra pessoa salvou este cenário enquanto você editava. Recarregue a página para ver a versão atual.");
    const antes = resumir((await c.query<Vaga>("SELECT posicao, papel, ordem, salario::float salario, moradia::float moradia, comissao::float comissao FROM fut_montagem_vagas WHERE montagem_id = $1", [id])).rows);
    await c.query(
      `UPDATE fut_montagens SET nome = $2, temporada = $3, meses = $4, observacao = $5, versao = versao + 1, atualizado_por = $6, atualizado_em = now() WHERE id = $1`,
      [id, d.nome, d.temporada, d.meses, d.observacao, u.id]);
    if((await c.query("SELECT 1 FROM fut_reservas r JOIN fut_montagem_vagas v ON v.id=r.vaga WHERE v.montagem_id=$1",[id])).rowCount)throw new ErroMontagem("Cenário com histórico de reservas. Copie como nova versão.")
    await c.query("DELETE FROM fut_montagem_vagas WHERE montagem_id = $1", [id]);
    for (const v of d.vagas)
      await c.query(`INSERT INTO fut_montagem_vagas (montagem_id, posicao, papel, ordem, salario, moradia, comissao, observacao) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, v.posicao, v.papel, v.ordem, v.salario, v.moradia, v.comissao, v.observacao]);
    const depois = resumir(d.vagas);
    await auditar(c, u, "futebol.montagem_salvar", d.nome, { montagem: id, versao: versao + 1, total_antes: antes.total, total_depois: depois.total, vagas: depois.atletas });
    return { versao: versao + 1, total: depois.total };
  });
}

/** Novo cenário: cópia de outro (para comparar alternativas) ou em branco com uma vaga de titular por posição. */
export async function criarMontagem(u: Usuario, d: { nome: string; temporada?: number | null; copiar_de?: string | null; chave_envio: string }) {
  exigir(u, true);
  const nome = z.string().trim().min(2, "Dê um nome ao cenário.").max(100).parse(d.nome);
  const chave = z.string().uuid().parse(d.chave_envio);
  const temporada = d.temporada ?? (await temporadaAtual());
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM fut_montagens WHERE chave_envio = $1", [chave])).rows[0];
    if (ja) return ja.id;
    let base: { meses: number | null; observacao: string | null; vagas: Vaga[] } | null = null;
    if (d.copiar_de) {
      const o = await obterMontagem(u, d.copiar_de);
      if (!o) throw new ErroMontagem("Cenário de origem não encontrado.");
      base = { meses: o.meses, observacao: o.observacao, vagas: o.vagas };
    }
    const id = (await c.query<{ id: string }>(
      "INSERT INTO fut_montagens (nome, temporada, meses, observacao, criado_por, atualizado_por, chave_envio) VALUES ($1,$2,$3,$4,$5,$5,$6) RETURNING id",
      [nome, temporada, base?.meses ?? null, base?.observacao ?? null, u.id, chave])).rows[0].id;
    const vagas: Vaga[] = base?.vagas ?? (await import("@/lib/futebol/montagem")).POSICOES.map((p) => ({ posicao: p.id, papel: "titular" as Papel, ordem: 1, salario: 0, moradia: 0, comissao: 0 }));
    for (const v of vagas)
      await c.query(`INSERT INTO fut_montagem_vagas (montagem_id, posicao, papel, ordem, salario, moradia, comissao, observacao) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, v.posicao, v.papel, v.ordem, v.salario, v.moradia, v.comissao, v.observacao ?? null]);
    await auditar(c, u, "futebol.montagem_criar", nome, { montagem: id, copia_de: d.copiar_de ?? null, total: resumir(vagas).total });
    return id;
  });
}

export async function arquivarMontagem(u: Usuario, id: string, arquivar: boolean) {
  exigir(u, true);
  await transaction(async (c) => {
    const r = await c.query<{ nome: string }>("UPDATE fut_montagens SET arquivado = $2, versao = versao + 1, atualizado_por = $3, atualizado_em = now() WHERE id = $1 RETURNING nome", [id, arquivar, u.id]);
    if (!r.rows[0]) throw new ErroMontagem("Cenário não encontrado.");
    await auditar(c, u, arquivar ? "futebol.montagem_arquivar" : "futebol.montagem_reabrir", r.rows[0].nome, { montagem: id });
  });
}

export { custoVaga, ORDEM_BASE };
