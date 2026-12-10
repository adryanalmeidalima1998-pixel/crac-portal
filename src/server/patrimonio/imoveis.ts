import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { proximoCodigo } from "../numeracao";
import { ErroPatrimonio, UUID, entidadesPat, exigir, hoje, historico, lerHistorico, like, parametros, pode } from "./comum";
import { STATUS_CONTRATO, situacaoVigencia, type StatusContrato } from "@/lib/juridico/contratos";
import { podeArea, permite } from "@/lib/permissoes";
import {
  alertaLocacao, atrasada, papelDoTipo, situacaoDocumento, type Papel, type SituacaoDocumento, type SituacaoManutencao,
} from "@/lib/patrimonio/regras";

// ---------------------------------------------------------------- imóvel

const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const idOpc = z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null);
export const ImovelEntrada = z.object({
  entidade_id: z.string().uuid("Escolha a entidade."),
  imovel_pai_id: idOpc,
  nome: z.string().trim().min(2, "Informe o nome.").max(120),
  categoria: z.enum(["estadio", "centro_treinamento", "sede", "alojamento", "loja", "sala", "campo", "estacionamento", "terreno", "outro"]),
  tipo_vinculo: z.enum(["proprio", "locado_de_terceiro", "cedido", "comodato"]),
  proprietario_id: idOpc,
  responsavel_id: idOpc,
  endereco: opc(300), cidade: opc(80),
  uf: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/, "UF com duas letras.").optional().nullable().transform((v) => v || null),
  cep: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "") || null).refine((v) => !v || v.length === 8, "CEP com 8 dígitos."),
  matricula: opc(80),
  area_m2: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().positive("Área inválida.").max(99_999_999)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  situacao: z.enum(["em_uso", "disponivel", "em_reforma", "interditado", "desativado"]).default("em_uso"),
  observacoes: opc(2000),
  chave_envio: z.string().uuid(),
});
export type ImovelEntrada = z.infer<typeof ImovelEntrada>;

async function conferirImovel(c: PoolClient, u: Usuario, d: ImovelEntrada, id: string | null) {
  const ents = await entidadesPat(u);
  if (!ents.includes(d.entidade_id)) throw new ErroPatrimonio("Entidade fora do seu acesso.");
  if (d.imovel_pai_id) {
    const pai = (await c.query<{ entidade_id: string; imovel_pai_id: string | null }>("SELECT entidade_id, imovel_pai_id FROM pat_imoveis WHERE id = $1", [d.imovel_pai_id])).rows[0];
    if (!pai || !ents.includes(pai.entidade_id)) throw new ErroPatrimonio("Imóvel principal não encontrado.");
    if (pai.imovel_pai_id) throw new ErroPatrimonio("O espaço fica dentro de um imóvel, não de outro espaço.");
    if (id && d.imovel_pai_id === id) throw new ErroPatrimonio("O imóvel não pode estar dentro dele mesmo.");
    if (id && (await c.query("SELECT 1 FROM pat_imoveis WHERE imovel_pai_id = $1", [id])).rowCount) throw new ErroPatrimonio("Este imóvel tem espaços: ele não pode virar espaço de outro.");
    if (pai.entidade_id !== d.entidade_id) throw new ErroPatrimonio("O espaço precisa ser da mesma entidade do imóvel.");
  }
  if (d.tipo_vinculo !== "proprio" && !d.imovel_pai_id && !d.proprietario_id) throw new ErroPatrimonio("Imóvel de terceiro: informe o proprietário (cadastro de parceiros).");
  if (d.proprietario_id && !(await c.query("SELECT 1 FROM parceiros WHERE id = $1 AND ativo", [d.proprietario_id])).rowCount) throw new ErroPatrimonio("Proprietário inativo ou fora do cadastro.");
  if (d.responsavel_id && !(await c.query("SELECT 1 FROM usuarios WHERE id = $1 AND ativo", [d.responsavel_id])).rowCount) throw new ErroPatrimonio("Responsável inativo.");
}

export async function criarImovel(u: Usuario, d: ImovelEntrada) {
  exigir(u, "cadastrar");
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM pat_imoveis WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    await conferirImovel(c, u, d, null);
    const codigo = await proximoCodigo(c, "IM");
    const r = await c.query<{ id: string }>(
      `INSERT INTO pat_imoveis (codigo, entidade_id, imovel_pai_id, nome, categoria, tipo_vinculo, proprietario_id, responsavel_id, endereco, cidade, uf, cep, matricula,
         area_m2, situacao, observacoes, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [codigo, d.entidade_id, d.imovel_pai_id, d.nome, d.categoria, d.tipo_vinculo, d.proprietario_id, d.responsavel_id ?? u.id, d.endereco, d.cidade, d.uf, d.cep,
        d.matricula, d.area_m2, d.situacao, d.observacoes, d.chave_envio, u.id]);
    await historico(c, u, "imovel", r.rows[0].id, "criar", { codigo, nome: d.nome });
    return r.rows[0].id;
  });
}

const CAMPOS_IMOVEL = ["entidade_id", "imovel_pai_id", "nome", "categoria", "tipo_vinculo", "proprietario_id", "responsavel_id", "endereco", "cidade", "uf", "cep", "matricula", "area_m2", "situacao", "observacoes"] as const;
export async function atualizarImovel(u: Usuario, id: string, d: ImovelEntrada) {
  exigir(u, "cadastrar");
  await transaction(async (c) => {
    const atual = (await c.query("SELECT *, area_m2::float area_m2 FROM pat_imoveis WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!atual || !(await entidadesPat(u)).includes(atual.entidade_id)) throw new ErroPatrimonio("Imóvel não encontrado.");
    await conferirImovel(c, u, d, id);
    const mudou: Record<string, { de: unknown; para: unknown }> = {};
    for (const k of CAMPOS_IMOVEL) if ((atual[k] ?? null) !== (d[k] ?? null)) mudou[k] = { de: atual[k] ?? null, para: d[k] ?? null };
    if (!Object.keys(mudou).length) return;
    await c.query(
      `UPDATE pat_imoveis SET entidade_id=$2, imovel_pai_id=$3, nome=$4, categoria=$5, tipo_vinculo=$6, proprietario_id=$7, responsavel_id=$8, endereco=$9, cidade=$10,
         uf=$11, cep=$12, matricula=$13, area_m2=$14, situacao=$15, observacoes=$16, atualizado_em=now() WHERE id=$1`,
      [id, d.entidade_id, d.imovel_pai_id, d.nome, d.categoria, d.tipo_vinculo, d.proprietario_id, d.responsavel_id, d.endereco, d.cidade, d.uf, d.cep, d.matricula,
        d.area_m2, d.situacao, d.observacoes]);
    await historico(c, u, "imovel", id, "editar", { alteracoes: mudou });
  });
}

// ---------------------------------------------------------------- documentos

const MIMES = ["application/pdf", "image/png", "image/jpeg", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
export const DocumentoEntrada = z.object({
  imovel_id: z.string().uuid(),
  tipo: z.enum(["escritura", "matricula", "iptu", "alvara", "avcb", "habite_se", "laudo", "seguro", "licenca_ambiental", "outro"]),
  descricao: opc(300), numero: opc(80),
  emissao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")).transform((v) => v || null),
  substitui_id: idOpc,
  chave_envio: z.string().uuid(),
});
export type DocumentoEntrada = z.infer<typeof DocumentoEntrada>;

export async function registrarDocumento(u: Usuario, d: DocumentoEntrada, arquivo: File | null) {
  exigir(u, "cadastrar");
  if (d.validade && d.emissao && d.validade < d.emissao) throw new ErroPatrimonio("A validade é anterior à emissão.");
  if (d.tipo === "outro" && !d.descricao) throw new ErroPatrimonio("Descreva o documento.");
  let bytes: Buffer | null = null;
  if (arquivo && arquivo.size) {
    if (arquivo.size > 5 * 1024 * 1024) throw new ErroPatrimonio("O arquivo pode ter até 5 MB.");
    if (!MIMES.includes(arquivo.type)) throw new ErroPatrimonio("Formatos aceitos: PDF, imagem ou Word.");
    bytes = Buffer.from(await arquivo.arrayBuffer());
  }
  return transaction(async (c) => {
    const ja = (await c.query<{ id: string }>("SELECT id FROM pat_documentos WHERE chave_envio = $1", [d.chave_envio])).rows[0];
    if (ja) return ja.id;
    const im = (await c.query<{ entidade_id: string }>("SELECT entidade_id FROM pat_imoveis WHERE id = $1 FOR UPDATE", [d.imovel_id])).rows[0];
    if (!im || !(await entidadesPat(u)).includes(im.entidade_id)) throw new ErroPatrimonio("Imóvel não encontrado.");
    if (d.substitui_id) {
      const ant = (await c.query<{ imovel_id: string; substituido_por: string | null }>("SELECT imovel_id, substituido_por FROM pat_documentos WHERE id = $1 FOR UPDATE", [d.substitui_id])).rows[0];
      if (!ant || ant.imovel_id !== d.imovel_id) throw new ErroPatrimonio("Documento anterior não encontrado neste imóvel.");
      if (ant.substituido_por) throw new ErroPatrimonio("Este documento já foi renovado.");
    }
    const r = await c.query<{ id: string }>(
      `INSERT INTO pat_documentos (imovel_id, tipo, descricao, numero, emissao, validade, arquivo, arquivo_nome, mime, tamanho, chave_envio, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [d.imovel_id, d.tipo, d.descricao, d.numero, d.emissao, d.validade, bytes, bytes ? arquivo!.name.slice(0, 200) : null, bytes ? arquivo!.type : null, bytes?.length ?? null, d.chave_envio, u.id]);
    if (d.substitui_id) await c.query("UPDATE pat_documentos SET substituido_por = $2 WHERE id = $1", [d.substitui_id, r.rows[0].id]);
    await historico(c, u, "imovel", d.imovel_id, d.substitui_id ? "documento_renovado" : "documento", { tipo: d.tipo, numero: d.numero, validade: d.validade });
    return r.rows[0].id;
  });
}

export async function arquivoDocumento(u: Usuario, id: string) {
  if (!UUID.test(id)) return null;
  const ents = await entidadesPat(u);
  return one<{ arquivo: Buffer; arquivo_nome: string; mime: string }>(
    `SELECT d.arquivo, d.arquivo_nome, d.mime FROM pat_documentos d JOIN pat_imoveis i ON i.id = d.imovel_id
     WHERE d.id = $1 AND d.arquivo IS NOT NULL AND i.entidade_id = ANY($2::uuid[])`, [id, ents]);
}

export type LinhaDocumento = {
  id: string; imovel_id: string; imovel: string; imovel_codigo: string; tipo: string; descricao: string | null; numero: string | null; emissao: string | null;
  validade: string | null; tem_arquivo: boolean; substituido: boolean; situacao: SituacaoDocumento; dias: number | null;
};
export async function listarDocumentos(u: Usuario, f: { imovel?: string | null; situacao?: string | null } = {}) {
  const ents = await entidadesPat(u);
  if (!ents.length) return [];
  const p: unknown[] = [ents];
  const w = ["i.entidade_id = ANY($1::uuid[])"];
  if (f.imovel && UUID.test(f.imovel)) { p.push(f.imovel); w.push(`(i.id = $${p.length} OR i.imovel_pai_id = $${p.length})`); }
  const { dias_alerta_documento: da } = await parametros();
  const h = hoje();
  const l = await query<Omit<LinhaDocumento, "situacao" | "dias">>(
    `SELECT d.id, i.id imovel_id, i.nome imovel, i.codigo imovel_codigo, d.tipo, d.descricao, d.numero, to_char(d.emissao,'YYYY-MM-DD') emissao,
            to_char(d.validade,'YYYY-MM-DD') validade, d.arquivo IS NOT NULL tem_arquivo, d.substituido_por IS NOT NULL substituido
     FROM pat_documentos d JOIN pat_imoveis i ON i.id = d.imovel_id WHERE ${w.join(" AND ")}
     ORDER BY d.substituido_por IS NOT NULL, d.validade NULLS LAST, i.nome LIMIT 1000`, p);
  const out = l.map((x) => ({ ...x, ...situacaoDocumento(x.validade, h, da, x.substituido) }));
  if (f.situacao === "alerta") return out.filter((x) => x.situacao === "vencido" || x.situacao === "vence_em_breve");
  if (f.situacao && /^[a-z_]+$/.test(f.situacao)) return out.filter((x) => x.situacao === f.situacao);
  return out;
}

// ---------------------------------------------------------------- locações

export type LinhaLocacao = {
  id: string; imovel_id: string; imovel: string; imovel_codigo: string; papel: Papel; contrato_id: string; contrato: string; tipo: string; status: StatusContrato;
  situacao: StatusContrato; parte: string | null; vigencia_inicio: string; vigencia_fim: string | null; valor_total: number; titulo: string | null; titulo_id: string | null;
  titulo_tipo: "pagar" | "receber" | null; em_aberto: number; liquidado: number; proximo_vencimento: string | null; ativacao_situacao: string;
  alerta: string | null; dias: number | null;
};

/** Locações (imóvel + contrato + título financeiro). A direção é a do contrato (tipo) e do título. */
export async function listarLocacoes(u: Usuario, f: { imovel?: string | null; papel?: string | null; ativas?: boolean } = {}): Promise<LinhaLocacao[]> {
  const ents = await entidadesPat(u);
  if (!ents.length) return [];
  const p: unknown[] = [ents];
  const w = ["i.entidade_id = ANY($1::uuid[])"];
  if (f.imovel && UUID.test(f.imovel)) { p.push(f.imovel); w.push(`(i.id = $${p.length} OR i.imovel_pai_id = $${p.length})`); }
  if (f.papel === "locador" || f.papel === "locatario") { p.push(f.papel); w.push(`l.papel = $${p.length}`); }
  if (f.ativas) w.push("k.status NOT IN ('cancelado','encerrado','distratado')");
  const linhas = await query<Omit<LinhaLocacao, "situacao" | "alerta" | "dias">>(
    `SELECT l.id, i.id imovel_id, i.nome imovel, i.codigo imovel_codigo, l.papel, k.id contrato_id, k.numero contrato, t.nome tipo, k.status,
            (SELECT COALESCE(pa.nome_fantasia, pa.nome) FROM jur_partes jp JOIN parceiros pa ON pa.id = jp.parceiro_id WHERE jp.contrato_id = k.id ORDER BY jp.ordem LIMIT 1) parte,
            to_char(k.vigencia_inicio,'YYYY-MM-DD') vigencia_inicio, to_char(k.vigencia_fim,'YYYY-MM-DD') vigencia_fim, k.valor_total::float valor_total,
            ft.numero titulo, ft.id titulo_id, ft.tipo titulo_tipo, k.ativacao_situacao,
            COALESCE((SELECT SUM(fp.valor - COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = fp.id AND b.estornada_em IS NULL), 0)) FROM fin_parcelas fp WHERE fp.titulo_id = ft.id), 0)::float em_aberto,
            COALESCE((SELECT SUM(b.valor) FROM fin_baixas b JOIN fin_parcelas fp ON fp.id = b.parcela_id WHERE fp.titulo_id = ft.id AND b.estornada_em IS NULL), 0)::float liquidado,
            (SELECT to_char(MIN(fp.vencimento),'YYYY-MM-DD') FROM fin_parcelas fp WHERE fp.titulo_id = ft.id
               AND fp.valor > COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = fp.id AND b.estornada_em IS NULL), 0)) proximo_vencimento
     FROM pat_locacoes l JOIN pat_imoveis i ON i.id = l.imovel_id JOIN jur_contratos k ON k.id = l.contrato_id JOIN jur_tipos t ON t.id = k.tipo_id
     LEFT JOIN fin_titulos ft ON ft.id = k.titulo_id AND ft.cancelado_em IS NULL
     WHERE ${w.join(" AND ")} ORDER BY k.vigencia_fim NULLS LAST, k.numero LIMIT 1000`, p);
  const h = hoje();
  const { dias_alerta_locacao: da } = await parametros();
  return linhas.map((x) => {
    const situacao = situacaoVigencia(x.status, x.vigencia_inicio, x.vigencia_fim, h);
    const assinado = x.status === "assinado" || x.status === "vigente";
    const a = assinado ? alertaLocacao(x.vigencia_inicio, x.vigencia_fim, h, da) : null;
    return { ...x, situacao, alerta: a?.alerta ?? null, dias: a?.dias ?? null };
  });
}

/** Vincula uma locação ao contrato (na geração da minuta pelo imóvel ou depois, com contrato já existente). */
export async function vincularLocacaoNaTransacao(c: PoolClient, u: Usuario, imovelId: string, contratoId: string) {
  if (!UUID.test(imovelId)) throw new ErroPatrimonio("Imóvel não encontrado.");
  const ents = await entidadesPat(u);
  const im = (await c.query<{ entidade_id: string; nome: string; situacao: string }>("SELECT entidade_id, nome, situacao FROM pat_imoveis WHERE id = $1 FOR UPDATE", [imovelId])).rows[0];
  if (!im || !ents.includes(im.entidade_id)) throw new ErroPatrimonio("Imóvel não encontrado.");
  if (im.situacao === "desativado") throw new ErroPatrimonio("Imóvel desativado não recebe locação.");
  const k = (await c.query<{ numero: string; especie: string; status: string; entidade_id: string; codigo: string }>(
    "SELECT k.numero, k.especie, k.status, k.entidade_id, t.codigo FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id WHERE k.id = $1", [contratoId])).rows[0];
  if (!k || !ents.includes(k.entidade_id)) throw new ErroPatrimonio("Contrato não encontrado.");
  const papel = papelDoTipo(k.codigo);
  if (!papel) throw new ErroPatrimonio("Só contratos de locação (clube locador ou locatário) entram em uma locação.");
  if (k.especie !== "contrato") throw new ErroPatrimonio("Vincule o contrato inicial; aditivos e distrato seguem com ele.");
  if (k.status === "cancelado") throw new ErroPatrimonio("Contrato cancelado.");
  const ja = (await c.query<{ imovel_id: string }>("SELECT imovel_id FROM pat_locacoes WHERE contrato_id = $1", [contratoId])).rows[0];
  if (ja) {
    if (ja.imovel_id === imovelId) return { repetido: true };
    throw new ErroPatrimonio(`O contrato ${k.numero} já está vinculado a outro imóvel.`);
  }
  await c.query("INSERT INTO pat_locacoes (imovel_id, contrato_id, papel, criado_por) VALUES ($1,$2,$3,$4)", [imovelId, contratoId, papel, u.id]);
  await historico(c, u, "imovel", imovelId, "locacao_vinculada", { contrato: k.numero, papel });
  return { repetido: false };
}

/** Confere, na geração da minuta pelo imóvel, que a parte contratante é a entidade configurada da CRAC Propriedades. */
export async function conferirEntidadeLocacao(entidadeId: string) {
  const p = await parametros();
  if (p.entidade_id && p.entidade_id !== entidadeId)
    throw new ErroPatrimonio(`A locação sai em nome da entidade configurada em Patrimônio > Configuração (${p.entidade}).`);
}

export async function vincularLocacao(u: Usuario, imovelId: string, contratoId: string) {
  exigir(u, "cadastrar");
  return transaction((c) => vincularLocacaoNaTransacao(c, u, imovelId, contratoId));
}

export async function desvincularLocacao(u: Usuario, locacaoId: string, motivo: string) {
  exigir(u, "cadastrar");
  if (motivo.trim().length < 5) throw new ErroPatrimonio("Explique por que a locação está sendo desvinculada.");
  await transaction(async (c) => {
    const l = (await c.query<{ imovel_id: string; numero: string; entidade_id: string }>(
      "SELECT l.imovel_id, k.numero, i.entidade_id FROM pat_locacoes l JOIN jur_contratos k ON k.id = l.contrato_id JOIN pat_imoveis i ON i.id = l.imovel_id WHERE l.id = $1 FOR UPDATE OF l", [locacaoId])).rows[0];
    if (!l || !(await entidadesPat(u)).includes(l.entidade_id)) throw new ErroPatrimonio("Locação não encontrada.");
    await c.query("DELETE FROM pat_locacoes WHERE id = $1", [locacaoId]);
    await historico(c, u, "imovel", l.imovel_id, "locacao_desvinculada", { contrato: l.numero, motivo: motivo.trim().slice(0, 500) });
  });
}

/** Contratos de locação ainda sem imóvel, para vincular. */
export async function contratosSemImovel(u: Usuario) {
  const ents = await entidadesPat(u);
  return query<{ id: string; numero: string; tipo: string; status: string; parte: string | null }>(
    `SELECT k.id, k.numero, t.nome tipo, k.status,
            (SELECT COALESCE(pa.nome_fantasia, pa.nome) FROM jur_partes jp JOIN parceiros pa ON pa.id = jp.parceiro_id WHERE jp.contrato_id = k.id ORDER BY jp.ordem LIMIT 1) parte
     FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id
     WHERE t.codigo IN ('locacao','locacao_locatario') AND k.especie = 'contrato' AND k.status <> 'cancelado' AND k.entidade_id = ANY($1::uuid[])
       AND NOT EXISTS (SELECT 1 FROM pat_locacoes l WHERE l.contrato_id = k.id) ORDER BY k.numero DESC LIMIT 200`, [ents]);
}

// ---------------------------------------------------------------- leitura

export type LinhaImovel = {
  id: string; codigo: string; nome: string; categoria: string; tipo_vinculo: string; situacao: string; cidade: string | null; uf: string | null; entidade: string;
  pai_id: string | null; pai: string | null; responsavel: string | null; proprietario: string | null; espacos: number; bens: number; locacoes: number; manutencoes_abertas: number;
  docs_alerta: number;
};
export async function listarImoveis(u: Usuario, f: { q?: string | null; situacao?: string | null; categoria?: string | null; espacos?: boolean } = {}) {
  const ents = await entidadesPat(u);
  if (!ents.length) return [];
  const p: unknown[] = [ents];
  const w = ["i.entidade_id = ANY($1::uuid[])"];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  if (!f.espacos) w.push("i.imovel_pai_id IS NULL");
  if (f.situacao && /^[a-z_]+$/.test(f.situacao)) add("i.situacao = ?", f.situacao);
  if (f.categoria && /^[a-z_]+$/.test(f.categoria)) add("i.categoria = ?", f.categoria);
  if (f.q?.trim()) add("(i.nome ILIKE ? OR i.codigo ILIKE ? OR COALESCE(i.endereco,'') ILIKE ? OR COALESCE(i.matricula,'') ILIKE ?)", like(f.q));
  const { dias_alerta_documento: da } = await parametros();
  return query<LinhaImovel>(
    `SELECT i.id, i.codigo, i.nome, i.categoria, i.tipo_vinculo, i.situacao, i.cidade, i.uf, e.nome_curto entidade, pi.id pai_id, pi.nome pai, us.nome responsavel,
            COALESCE(pa.nome_fantasia, pa.nome) proprietario,
            (SELECT COUNT(*) FROM pat_imoveis x WHERE x.imovel_pai_id = i.id)::int espacos,
            (SELECT COUNT(*) FROM pat_bens b WHERE b.situacao <> 'baixado' AND (b.imovel_id = i.id OR b.imovel_id IN (SELECT x.id FROM pat_imoveis x WHERE x.imovel_pai_id = i.id)))::int bens,
            (SELECT COUNT(*) FROM pat_locacoes l JOIN jur_contratos k ON k.id = l.contrato_id WHERE k.status NOT IN ('cancelado','encerrado','distratado')
               AND (l.imovel_id = i.id OR l.imovel_id IN (SELECT x.id FROM pat_imoveis x WHERE x.imovel_pai_id = i.id)))::int locacoes,
            (SELECT COUNT(*) FROM pat_manutencoes m WHERE m.situacao IN ('aberta','em_andamento','aguardando_compra')
               AND (m.imovel_id = i.id OR m.imovel_id IN (SELECT x.id FROM pat_imoveis x WHERE x.imovel_pai_id = i.id)))::int manutencoes_abertas,
            (SELECT COUNT(*) FROM pat_documentos d WHERE d.substituido_por IS NULL AND d.validade IS NOT NULL
               AND d.validade <= (now() AT TIME ZONE 'America/Sao_Paulo')::date + $${p.length + 1}::int
               AND (d.imovel_id = i.id OR d.imovel_id IN (SELECT x.id FROM pat_imoveis x WHERE x.imovel_pai_id = i.id)))::int docs_alerta
     FROM pat_imoveis i JOIN entidades e ON e.id = i.entidade_id LEFT JOIN pat_imoveis pi ON pi.id = i.imovel_pai_id
     LEFT JOIN usuarios us ON us.id = i.responsavel_id LEFT JOIN parceiros pa ON pa.id = i.proprietario_id
     WHERE ${w.join(" AND ")} ORDER BY i.situacao = 'desativado', COALESCE(pi.nome, i.nome), i.imovel_pai_id NULLS FIRST, i.nome LIMIT 1000`, [...p, da]);
}

export type Imovel = {
  id: string; codigo: string; entidade_id: string; entidade: string; imovel_pai_id: string | null; pai: string | null; nome: string; categoria: string; tipo_vinculo: string;
  proprietario_id: string | null; proprietario: string | null; responsavel_id: string | null; responsavel: string | null; endereco: string | null; cidade: string | null;
  uf: string | null; cep: string | null; matricula: string | null; area_m2: number | null; situacao: string; observacoes: string | null; criado_em: string;
};
export async function obterImovel(u: Usuario, id: string) {
  if (!UUID.test(id)) return null;
  const ents = await entidadesPat(u);
  const i = await one<Imovel>(
    `SELECT i.id, i.codigo, i.entidade_id, e.nome_curto entidade, i.imovel_pai_id, pi.nome pai, i.nome, i.categoria, i.tipo_vinculo, i.proprietario_id,
            COALESCE(pa.nome_fantasia, pa.nome) proprietario, i.responsavel_id, us.nome responsavel, i.endereco, i.cidade, i.uf, i.cep, i.matricula, i.area_m2::float area_m2,
            i.situacao, i.observacoes, to_char(i.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') criado_em
     FROM pat_imoveis i JOIN entidades e ON e.id = i.entidade_id LEFT JOIN pat_imoveis pi ON pi.id = i.imovel_pai_id
     LEFT JOIN parceiros pa ON pa.id = i.proprietario_id LEFT JOIN usuarios us ON us.id = i.responsavel_id
     WHERE i.id = $1 AND i.entidade_id = ANY($2::uuid[])`, [id, ents]);
  if (!i) return null;
  const h = hoje();
  const [espacos, documentos, locacoes, bens, manutencoes, hist, livres] = await Promise.all([
    query<{ id: string; codigo: string; nome: string; categoria: string; situacao: string }>(
      "SELECT id, codigo, nome, categoria, situacao FROM pat_imoveis WHERE imovel_pai_id = $1 ORDER BY nome", [id]),
    listarDocumentos(u, { imovel: id }),
    listarLocacoes(u, { imovel: id }),
    query<{ id: string; codigo: string; plaqueta: string | null; descricao: string; categoria: string; situacao: string; local: string }>(
      `SELECT b.id, b.codigo, b.plaqueta, b.descricao, b.categoria, b.situacao, x.nome local FROM pat_bens b JOIN pat_imoveis x ON x.id = b.imovel_id
       WHERE b.situacao <> 'baixado' AND (x.id = $1 OR x.imovel_pai_id = $1) ORDER BY x.nome, b.descricao LIMIT 500`, [id]),
    query<{ id: string; numero: string; titulo: string; situacao: SituacaoManutencao; prazo: string; responsavel: string; local: string | null }>(
      `SELECT m.id, m.numero, m.titulo, m.situacao, to_char(m.prazo,'YYYY-MM-DD') prazo, us.nome responsavel, COALESCE(x.nome, b.descricao) local
       FROM pat_manutencoes m JOIN usuarios us ON us.id = m.responsavel_id LEFT JOIN pat_imoveis x ON x.id = m.imovel_id LEFT JOIN pat_bens b ON b.id = m.bem_id
       WHERE x.id = $1 OR x.imovel_pai_id = $1 OR b.imovel_id IN (SELECT y.id FROM pat_imoveis y WHERE y.id = $1 OR y.imovel_pai_id = $1)
       ORDER BY m.situacao IN ('concluida','cancelada'), m.prazo DESC LIMIT 200`, [id]),
    lerHistorico("imovel", id),
    pode(u, "cadastrar") ? contratosSemImovel(u) : Promise.resolve([]),
  ]);
  return {
    ...i, espacos, documentos, locacoes, bens, manutencoes: manutencoes.map((m) => ({ ...m, atrasada: atrasada(m.situacao, m.prazo, h) })), historico: hist, contratosLivres: livres,
    pode_cadastrar: pode(u, "cadastrar"), pode_manutencao: pode(u, "manutencao"),
    // Minuta de locação: quem elabora contrato de patrimônio (e acessa o Jurídico).
    pode_minuta: podeArea(u.perfil, "juridico") && (u.perfil === "admin" || u.perfil === "presidencia" || u.perfil === "juridico" || u.perfil === "administrativo"),
    ve_contrato: podeArea(u.perfil, "juridico"), ve_financeiro: podeArea(u.perfil, "financeiro") && permite(u.perfil, "fin.titulos", "ver"),
  };
}

export async function opcoesImovel(u: Usuario) {
  const ents = await entidadesPat(u);
  const [entidades, imoveis, parceiros, usuarios] = await Promise.all([
    query<{ id: string; nome: string }>("SELECT id, nome_curto nome FROM entidades WHERE ativa AND id = ANY($1::uuid[]) ORDER BY 2", [ents]),
    query<{ id: string; nome: string; entidade_id: string }>("SELECT id, codigo || ' · ' || nome nome, entidade_id FROM pat_imoveis WHERE imovel_pai_id IS NULL AND entidade_id = ANY($1::uuid[]) ORDER BY nome", [ents]),
    query<{ id: string; nome: string }>("SELECT id, COALESCE(nome_fantasia, nome) nome FROM parceiros WHERE ativo ORDER BY 2"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM usuarios WHERE ativo ORDER BY nome"),
  ]);
  return { entidades, imoveis, parceiros, usuarios };
}

/** Imóveis e espaços (para escolher o local de bens e manutenções). */
export async function locaisPatrimonio(u: Usuario) {
  const ents = await entidadesPat(u);
  return query<{ id: string; nome: string; entidade_id: string }>(
    `SELECT i.id, CASE WHEN p.id IS NULL THEN i.codigo || ' · ' || i.nome ELSE i.codigo || ' · ' || p.nome || ' > ' || i.nome END nome, i.entidade_id
     FROM pat_imoveis i LEFT JOIN pat_imoveis p ON p.id = i.imovel_pai_id
     WHERE i.entidade_id = ANY($1::uuid[]) AND i.situacao <> 'desativado' ORDER BY COALESCE(p.nome, i.nome), i.imovel_pai_id NULLS FIRST, i.nome`, [ents]);
}

// ---------------------------------------------------------------- parâmetros

export const ParametrosEntrada = z.object({
  organizacao: z.enum(["a_confirmar", "operacao_interna", "entidade_propria"]),
  entidade_id: z.string().uuid("Escolha a entidade contratante."),
  dias_alerta_documento: z.coerce.number().int().min(1).max(365),
  dias_alerta_locacao: z.coerce.number().int().min(1).max(365),
});
export async function salvarParametros(u: Usuario, d: z.infer<typeof ParametrosEntrada>) {
  exigir(u, "configurar", "Só presidência e administrador definem a organização da CRAC Propriedades.");
  await transaction(async (c) => {
    const e = (await c.query<{ tipo: string; nome: string; ativa: boolean; cnpj: string | null }>("SELECT tipo, nome, ativa, cnpj FROM entidades WHERE id = $1", [d.entidade_id])).rows[0];
    if (!e || !e.ativa) throw new ErroPatrimonio("Entidade inativa ou inexistente.");
    // Entidade própria só com uma entidade do tipo "propriedades" (com CNPJ). Operação interna é o próprio clube.
    if (d.organizacao === "entidade_propria" && (e.tipo !== "propriedades" || !e.cnpj))
      throw new ErroPatrimonio("Entidade própria: cadastre antes a CRAC Propriedades em Configurações > Entidades, com tipo Propriedades e o CNPJ real.");
    if (d.organizacao === "operacao_interna" && e.tipo !== "clube") throw new ErroPatrimonio("Operação interna: a parte contratante é a entidade do clube.");
    const antes = (await c.query("SELECT organizacao, entidade_id, dias_alerta_documento, dias_alerta_locacao FROM pat_parametros WHERE id FOR UPDATE")).rows[0];
    await c.query(
      `INSERT INTO pat_parametros (id, organizacao, entidade_id, dias_alerta_documento, dias_alerta_locacao, atualizado_por, atualizado_em) VALUES (true,$1,$2,$3,$4,$5,now())
       ON CONFLICT (id) DO UPDATE SET organizacao=$1, entidade_id=$2, dias_alerta_documento=$3, dias_alerta_locacao=$4, atualizado_por=$5, atualizado_em=now()`,
      [d.organizacao, d.entidade_id, d.dias_alerta_documento, d.dias_alerta_locacao, u.id]);
    await historico(c, u, "parametros", null, "salvar", { antes, depois: d });
    if (d.organizacao !== "a_confirmar")
      await c.query("UPDATE pendencias_configuracao SET resolvida_em = now(), resolvida_por = $1, resolucao = $2 WHERE chave = 'entidade_crac_propriedades' AND resolvida_em IS NULL",
        [u.id, d.organizacao === "operacao_interna" ? `Operação interna do clube (${e.nome}).` : `Entidade própria: ${e.nome}.`]);
  });
}

// ---------------------------------------------------------------- painel

export async function painelPropriedades(u: Usuario) {
  const ents = await entidadesPat(u);
  const prm = await parametros();
  const [imoveis, locacoes, docs, manut] = await Promise.all([
    query<{ imoveis: number; espacos: number; proprios: number; de_terceiros: number }>(
      `SELECT COUNT(*) FILTER (WHERE imovel_pai_id IS NULL)::int imoveis, COUNT(*) FILTER (WHERE imovel_pai_id IS NOT NULL)::int espacos,
              COUNT(*) FILTER (WHERE imovel_pai_id IS NULL AND tipo_vinculo = 'proprio')::int proprios,
              COUNT(*) FILTER (WHERE imovel_pai_id IS NULL AND tipo_vinculo <> 'proprio')::int de_terceiros
       FROM pat_imoveis WHERE situacao <> 'desativado' AND entidade_id = ANY($1::uuid[])`, [ents]),
    listarLocacoes(u, { ativas: true }),
    listarDocumentos(u, { situacao: "alerta" }),
    query<{ id: string; numero: string; titulo: string; situacao: SituacaoManutencao; prazo: string; responsavel: string; local: string | null; custo_previsto: number }>(
      `SELECT m.id, m.numero, m.titulo, m.situacao, to_char(m.prazo,'YYYY-MM-DD') prazo, us.nome responsavel, COALESCE(x.nome, b.descricao) local, m.custo_previsto::float custo_previsto
       FROM pat_manutencoes m JOIN usuarios us ON us.id = m.responsavel_id LEFT JOIN pat_imoveis x ON x.id = m.imovel_id LEFT JOIN pat_bens b ON b.id = m.bem_id
       WHERE m.situacao IN ('aberta','em_andamento','aguardando_compra') AND m.entidade_id = ANY($1::uuid[]) ORDER BY m.prazo, m.numero LIMIT 200`, [ents]),
  ]);
  const h = hoje();
  const mt = manut.map((m) => ({ ...m, atrasada: atrasada(m.situacao, m.prazo, h) }));
  const vig = locacoes.filter((l) => l.situacao === "vigente" || l.situacao === "assinado");
  return {
    parametros: prm, totais: imoveis[0],
    locacoes, documentos: docs, manutencoes: mt,
    kpi: {
      locacoes_vigentes: vig.length,
      a_receber: vig.filter((l) => l.papel === "locador").reduce((a, l) => a + l.em_aberto, 0),
      a_pagar: vig.filter((l) => l.papel === "locatario").reduce((a, l) => a + l.em_aberto, 0),
      vencendo: locacoes.filter((l) => l.alerta === "vence_em_breve" || l.alerta === "vencida").length,
      manut_abertas: mt.length, manut_atrasadas: mt.filter((m) => m.atrasada).length,
      docs_vencidos: docs.filter((d) => d.situacao === "vencido").length, docs_vencendo: docs.filter((d) => d.situacao === "vence_em_breve").length,
    },
  };
}

/** Pendências do Patrimônio para "Minhas pendências". */
export async function pendenciasPatrimonio(u: Usuario) {
  if (!pode(u, "ver")) return null;
  const ents = await entidadesPat(u);
  const h = hoje();
  const m = await query<{ responsavel_id: string; prazo: string }>(
    "SELECT responsavel_id, to_char(prazo,'YYYY-MM-DD') prazo FROM pat_manutencoes WHERE situacao IN ('aberta','em_andamento','aguardando_compra') AND prazo < $2::date AND entidade_id = ANY($1::uuid[])", [ents, h]);
  const gestor = pode(u, "manutencao");
  const docs = pode(u, "cadastrar") ? await listarDocumentos(u, { situacao: "alerta" }) : [];
  const loc = pode(u, "cadastrar") ? (await listarLocacoes(u, { ativas: true })).filter((l) => l.alerta === "vence_em_breve" || l.alerta === "vencida").length : 0;
  return {
    minhas_atrasadas: m.filter((x) => x.responsavel_id === u.id).length,
    atrasadas: gestor ? m.filter((x) => x.responsavel_id !== u.id).length : 0,
    docs_vencidos: docs.filter((d) => d.situacao === "vencido").length, docs_vencendo: docs.filter((d) => d.situacao === "vence_em_breve").length,
    locacoes_vencendo: loc,
  };
}

export { STATUS_CONTRATO };
