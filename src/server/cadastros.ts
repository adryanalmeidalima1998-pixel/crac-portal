import "server-only";
import { z } from "zod";
import { one, query, transaction } from "./db";
import type { Usuario } from "./auth";
import { permite, type Acao, type Recurso } from "@/lib/permissoes";

export class ErroCadastro extends Error {}
export function exigirCadastro(u: Usuario, recurso: Recurso, acao: Acao) {
  if (!permite(u.perfil, recurso, acao)) throw new ErroCadastro("Seu perfil não pode fazer isso.");
}
const auditar = (u: Usuario, acao: string, alvo: string, detalhes: object) =>
  query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify(detalhes)]);

const texto = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const digitos = (v?: string | null) => (v ?? "").replace(/\D/g, "");

// ---------------------------------------------------------------- parceiros

export const PAPEIS = [
  { id: "fornecedor", nome: "Fornecedor" }, { id: "cliente", nome: "Cliente" }, { id: "patrocinador", nome: "Patrocinador" },
  { id: "atleta", nome: "Atleta" }, { id: "funcionario", nome: "Funcionário" }, { id: "locatario", nome: "Locatário" }, { id: "outro", nome: "Outro" },
] as const;
export type Parceiro = {
  id: string; tipo_pessoa: "PF" | "PJ"; nome: string; nome_fantasia: string | null; documento: string | null; papeis: string[];
  email: string | null; telefone: string | null; cidade: string | null; uf: string | null; observacoes: string | null; ativo: boolean; titulos: number;
};

const ATLETA_DO_PARCEIRO = `(SELECT min(s.id) FROM squad s WHERE s.parceiro_id = p.id HAVING count(*) = 1) atleta_id`;

export async function listarParceiros(u: Usuario, f: { q?: string | null; papel?: string | null; inativos?: boolean } = {}) {
  exigirCadastro(u, "cad.parceiros", "ver");
  const p: unknown[] = [];
  const w: string[] = [];
  if (!f.inativos) w.push("p.ativo");
  if (f.q?.trim()) { p.push(`%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`); w.push(`(p.nome ILIKE $${p.length} OR p.nome_fantasia ILIKE $${p.length} OR p.documento LIKE $${p.length})`); }
  if (f.papel && PAPEIS.some((x) => x.id === f.papel)) { p.push(f.papel); w.push(`$${p.length} = ANY(p.papeis)`); }
  return query<Parceiro & { atleta_id: number | null }>(
    `SELECT p.id, p.tipo_pessoa, p.nome, p.nome_fantasia, p.documento, p.papeis, p.email, p.telefone, p.cidade, p.uf, p.observacoes, p.ativo,
            (SELECT COUNT(*) FROM fin_titulos t WHERE t.parceiro_id = p.id)::int titulos, ${ATLETA_DO_PARCEIRO}
     FROM parceiros p ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY lower(p.nome) LIMIT 1000`,
    p,
  );
}

export async function obterParceiro(u: Usuario, id: string) {
  exigirCadastro(u, "cad.parceiros", "ver");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return one<Parceiro & { atleta_id: number | null }>(
    `SELECT p.id, p.tipo_pessoa, p.nome, p.nome_fantasia, p.documento, p.papeis, p.email, p.telefone, p.cidade, p.uf, p.observacoes, p.ativo,
            (SELECT COUNT(*) FROM fin_titulos t WHERE t.parceiro_id = p.id)::int titulos, ${ATLETA_DO_PARCEIRO} FROM parceiros p WHERE p.id = $1`,
    [id],
  );
}

export const ParceiroForm = z.object({
  id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  tipo_pessoa: z.enum(["PF", "PJ"]),
  nome: z.string().trim().min(2, "Informe o nome.").max(160),
  nome_fantasia: texto(160),
  documento: z.string().optional().transform((v) => digitos(v) || null),
  papeis: z.array(z.enum(["fornecedor", "cliente", "patrocinador", "atleta", "funcionario", "locatario", "outro"])).min(1, "Marque ao menos um papel."),
  email: texto(160),
  telefone: texto(40),
  cidade: texto(80),
  uf: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/, "UF inválida.").optional().transform((v) => v || null),
  observacoes: texto(2000),
  ativo: z.coerce.boolean().default(true),
}).superRefine((d, ctx) => {
  if (d.documento && d.tipo_pessoa === "PF" && d.documento.length !== 11) ctx.addIssue({ code: "custom", message: "CPF precisa de 11 dígitos." });
  if (d.documento && d.tipo_pessoa === "PJ" && d.documento.length !== 14) ctx.addIssue({ code: "custom", message: "CNPJ precisa de 14 dígitos." });
});

export async function salvarParceiro(u: Usuario, d: z.infer<typeof ParceiroForm>) {
  exigirCadastro(u, "cad.parceiros", d.id ? "alterar" : "incluir");
  try {
    if (d.id) {
      await query(
        `UPDATE parceiros SET tipo_pessoa=$2, nome=$3, nome_fantasia=$4, documento=$5, papeis=$6, email=$7, telefone=$8, cidade=$9, uf=$10,
           observacoes=$11, ativo=$12, atualizado_em=now() WHERE id=$1`,
        [d.id, d.tipo_pessoa, d.nome, d.nome_fantasia, d.documento, d.papeis, d.email, d.telefone, d.cidade, d.uf, d.observacoes, d.ativo],
      );
      await auditar(u, "parceiro.alterar", d.nome, { id: d.id });
      return d.id;
    }
    const r = await one<{ id: string }>(
      `INSERT INTO parceiros (tipo_pessoa, nome, nome_fantasia, documento, papeis, email, telefone, cidade, uf, observacoes, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [d.tipo_pessoa, d.nome, d.nome_fantasia, d.documento, d.papeis, d.email, d.telefone, d.cidade, d.uf, d.observacoes, u.id],
    );
    await auditar(u, "parceiro.incluir", d.nome, { id: r!.id });
    return r!.id;
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ErroCadastro("Já existe um parceiro com esse CPF/CNPJ.");
    throw e;
  }
}

/** Traz como parceiros as contrapartes já usadas nos lançamentos (sem duplicar nomes). */
export async function importarContrapartes(u: Usuario) {
  exigirCadastro(u, "cad.parceiros", "incluir");
  return transaction(async (c) => {
    const r = await c.query(
      `INSERT INTO parceiros (tipo_pessoa, nome, papeis, observacoes, criado_por)
       SELECT 'PJ', x.nome, x.papeis, 'Criado a partir dos lançamentos. Confira tipo de pessoa e documento.', $1
       FROM (SELECT min(trim(contraparte)) nome,
                    array_remove(ARRAY[CASE WHEN bool_or(tipo='despesa') THEN 'fornecedor' END, CASE WHEN bool_or(tipo='receita') THEN 'cliente' END], NULL) papeis
             FROM lancamentos WHERE length(trim(coalesce(contraparte,''))) >= 2 GROUP BY lower(trim(contraparte))) x
       WHERE NOT EXISTS (SELECT 1 FROM parceiros p WHERE lower(p.nome) = lower(x.nome))`,
      [u.id],
    );
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'parceiro.importar', 'lancamentos', $2)", [u.id, JSON.stringify({ criados: r.rowCount })]);
    return r.rowCount ?? 0;
  });
}

// ---------------------------------------------------------------- entidades, centros, naturezas

export async function listarEntidades(u: Usuario) {
  exigirCadastro(u, "cad.entidades", "ver");
  return query<{ id: string; nome: string; nome_curto: string; tipo: string; cnpj: string | null; ativa: boolean; observacoes: string | null; usuarios: number; titulos: number }>(
    `SELECT e.id, e.nome, e.nome_curto, e.tipo, e.cnpj, e.ativa, e.observacoes,
            (SELECT COUNT(*) FROM usuario_entidades ue WHERE ue.entidade_id = e.id)::int usuarios,
            (SELECT COUNT(*) FROM fin_titulos t WHERE t.entidade_id = e.id)::int titulos
     FROM entidades e ORDER BY e.nome_curto`,
  );
}

export const EntidadeForm = z.object({
  id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  nome: z.string().trim().min(2).max(120),
  nome_curto: z.string().trim().min(2).max(30),
  tipo: z.enum(["clube", "propriedades", "outra"]),
  cnpj: z.string().optional().transform((v) => digitos(v) || null).refine((v) => !v || v.length === 14, "CNPJ precisa de 14 dígitos."),
  observacoes: texto(1000),
  ativa: z.coerce.boolean().default(true),
});

export async function salvarEntidade(u: Usuario, d: z.infer<typeof EntidadeForm>) {
  exigirCadastro(u, "cad.entidades", d.id ? "alterar" : "incluir");
  try {
    if (d.id) {
      await query("UPDATE entidades SET nome=$2, nome_curto=$3, tipo=$4, cnpj=$5, observacoes=$6, ativa=$7 WHERE id=$1", [d.id, d.nome, d.nome_curto, d.tipo, d.cnpj, d.observacoes, d.ativa]);
    } else {
      await query("INSERT INTO entidades (nome, nome_curto, tipo, cnpj, observacoes) VALUES ($1,$2,$3,$4,$5)", [d.nome, d.nome_curto, d.tipo, d.cnpj, d.observacoes]);
    }
    await auditar(u, d.id ? "entidade.alterar" : "entidade.incluir", d.nome_curto, { cnpj: d.cnpj ? "informado" : "vazio", tipo: d.tipo });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ErroCadastro("Já existe uma entidade com esse nome.");
    throw e;
  }
}

/** Liga ou desliga o acesso de um usuário a uma entidade. */
export async function definirAcessoEntidade(u: Usuario, usuarioId: string, entidadeId: string, liberar: boolean) {
  exigirCadastro(u, "cad.entidades", "alterar");
  if (liberar) await query("INSERT INTO usuario_entidades (usuario_id, entidade_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [usuarioId, entidadeId]);
  else await query("DELETE FROM usuario_entidades WHERE usuario_id = $1 AND entidade_id = $2", [usuarioId, entidadeId]);
  await auditar(u, liberar ? "entidade.liberar_usuario" : "entidade.retirar_usuario", entidadeId, { usuario: usuarioId });
}

export async function acessosEntidades() {
  return query<{ usuario_id: string; entidade_id: string }>("SELECT usuario_id, entidade_id FROM usuario_entidades");
}

export async function listarCentros(u: Usuario, inativos = false) {
  exigirCadastro(u, "cad.centros", "ver");
  return query<{ id: string; nome: string; codigo: string | null; ativo: boolean; entidade: string | null; entidade_id: string | null }>(
    `SELECT c.id, c.nome, c.codigo, c.ativo, e.nome_curto entidade, c.entidade_id FROM centros_custo c LEFT JOIN entidades e ON e.id = c.entidade_id
     ${inativos ? "" : "WHERE c.ativo"} ORDER BY c.nome`,
  );
}

export async function listarNaturezas(u: Usuario, inativos = false) {
  exigirCadastro(u, "cad.naturezas", "ver");
  return query<{ id: string; nome: string; codigo: string | null; tipo: "receita" | "despesa"; grupo: string | null; ativo: boolean }>(
    `SELECT id, nome, codigo, tipo, grupo, ativo FROM categorias ${inativos ? "" : "WHERE ativo"} ORDER BY tipo, nome`,
  );
}

export const CentroForm = z.object({
  id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  nome: z.string().trim().min(2).max(80),
  codigo: texto(20),
  entidade_id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  ativo: z.coerce.boolean().default(true),
});
export async function salvarCentro(u: Usuario, d: z.infer<typeof CentroForm>) {
  exigirCadastro(u, "cad.centros", d.id ? "alterar" : "incluir");
  try {
    if (d.id) await query("UPDATE centros_custo SET nome=$2, codigo=$3, entidade_id=$4, ativo=$5 WHERE id=$1", [d.id, d.nome, d.codigo, d.entidade_id, d.ativo]);
    else await query("INSERT INTO centros_custo (nome, codigo, entidade_id) VALUES ($1,$2,$3)", [d.nome, d.codigo, d.entidade_id]);
    await auditar(u, d.id ? "centro.alterar" : "centro.incluir", d.nome, {});
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ErroCadastro("Já existe um centro de custo com esse nome.");
    throw e;
  }
}

export const NaturezaForm = z.object({
  id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  nome: z.string().trim().min(2).max(80),
  codigo: texto(20),
  tipo: z.enum(["receita", "despesa"]),
  grupo: texto(80),
  ativo: z.coerce.boolean().default(true),
});
export async function salvarNatureza(u: Usuario, d: z.infer<typeof NaturezaForm>) {
  exigirCadastro(u, "cad.naturezas", d.id ? "alterar" : "incluir");
  try {
    if (d.id) await query("UPDATE categorias SET nome=$2, codigo=$3, grupo=$4, ativo=$5 WHERE id=$1", [d.id, d.nome, d.codigo, d.grupo, d.ativo]);
    else await query("INSERT INTO categorias (nome, codigo, tipo, grupo) VALUES ($1,$2,$3,$4)", [d.nome, d.codigo, d.tipo, d.grupo]);
    await auditar(u, d.id ? "natureza.alterar" : "natureza.incluir", d.nome, { tipo: d.tipo });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new ErroCadastro("Já existe uma natureza com esse nome e tipo.");
    throw e;
  }
}

// ---------------------------------------------------------------- pendências de configuração

export async function pendenciasConfiguracao(apenasAbertas = true) {
  return query<{ chave: string; titulo: string; descricao: string; area: string; resolvida_em: string | null; resolvida_por: string | null; resolucao: string | null }>(
    `SELECT p.chave, p.titulo, p.descricao, p.area, to_char(p.resolvida_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') resolvida_em,
            u.nome resolvida_por, p.resolucao
     FROM pendencias_configuracao p LEFT JOIN usuarios u ON u.id = p.resolvida_por
     ${apenasAbertas ? "WHERE p.resolvida_em IS NULL" : ""} ORDER BY p.resolvida_em NULLS FIRST, p.titulo`,
  );
}

export async function resolverPendencia(u: Usuario, chave: string, resolucao: string) {
  if (!permite(u.perfil, "cfg.config", "pendencias")) throw new ErroCadastro("Só o administrador e a presidência registram decisões de configuração.");
  const r = resolucao.trim();
  if (r.length < 5) throw new ErroCadastro("Descreva a decisão tomada.");
  await transaction(async (c) => {
    const result = await c.query("UPDATE pendencias_configuracao SET resolvida_em = now(), resolvida_por = $2, resolucao = $3 WHERE chave = $1 AND resolvida_em IS NULL", [chave, u.id, r.slice(0, 1000)]);
    if (!result.rowCount) throw new ErroCadastro("Esta definição não existe ou já foi resolvida.");
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, "configuracao.resolver", chave, JSON.stringify({ resolucao: r.slice(0,1000) })]);
  });
}
