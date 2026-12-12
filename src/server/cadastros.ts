import "server-only";
import { z } from "zod";
import { one, query, transaction } from "./db";
import type { Usuario } from "./auth";
import { permite, type Acao, type Recurso } from "@/lib/permissoes";
import { normalizarDocumento, formatoCNPJ, formatoCPF, cnpjValido } from "@/lib/documentos-fiscais";
import { idsEntidades } from "./entidades";

export class ErroCadastro extends Error {}
export function exigirCadastro(u: Usuario, recurso: Recurso, acao: Acao) {
  if (!permite(u.perfil, recurso, acao)) throw new ErroCadastro("Seu perfil não pode fazer isso.");
}
const auditar = (u: Usuario, acao: string, alvo: string, detalhes: object) =>
  query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [u.id, acao, alvo, JSON.stringify(detalhes)]);

const texto = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);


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
  documento: z.string().optional().transform((v) => normalizarDocumento(v) || null),
  papeis: z.array(z.enum(["fornecedor", "cliente", "patrocinador", "atleta", "funcionario", "locatario", "outro"])).min(1, "Marque ao menos um papel."),
  email: texto(160),
  telefone: texto(40),
  cidade: texto(80),
  uf: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/, "UF inválida.").optional().transform((v) => v || null),
  observacoes: texto(2000),
  ativo: z.coerce.boolean().default(true),
}).superRefine((d, ctx) => {
  if (d.documento && d.tipo_pessoa === "PF" && !formatoCPF(d.documento)) ctx.addIssue({ code: "custom", message: "CPF precisa de 11 dígitos." });
  if (d.documento && d.tipo_pessoa === "PJ" && !formatoCNPJ(d.documento)) ctx.addIssue({ code: "custom", message: "CNPJ precisa de 12 caracteres e 2 dígitos verificadores." });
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
  return query<{ id: string; nome: string; nome_curto: string; tipo: string; cnpj: string | null; ativa: boolean; observacoes: string | null; natureza_juridica:string|null; endereco:string|null; representante:string|null; usuarios: number; titulos: number }>(
    `SELECT e.id, e.nome, e.nome_curto, e.tipo, e.cnpj, e.ativa, e.observacoes,e.natureza_juridica,e.endereco,e.representante,
            (SELECT COUNT(*) FROM usuario_entidades ue WHERE ue.entidade_id = e.id)::int usuarios,
            (SELECT COUNT(*) FROM fin_titulos t WHERE t.entidade_id = e.id)::int titulos
     FROM entidades e WHERE e.id=ANY($1::uuid[]) ORDER BY e.nome_curto`,[await idsEntidades(u)],
  );
}

export const EntidadeForm = z.object({
  id: z.string().uuid().optional().or(z.literal("")).transform((v) => v || null),
  nome: z.string().trim().min(2).max(120),
  nome_curto: z.string().trim().min(2).max(30),
  tipo: z.enum(["clube", "propriedades", "outra"]),
  cnpj: z.string().optional().transform((v) => normalizarDocumento(v) || null).refine((v) => !v || formatoCNPJ(v), "CNPJ precisa de 12 caracteres e 2 dígitos verificadores."),
  observacoes: texto(1000),
  natureza_juridica:z.enum(["associacao","saf","empresa","outra"]).optional().or(z.literal("")).transform(v=>v||null),
  endereco:texto(300),representante:texto(160),
  confirmar:z.boolean().default(false),
  ativa: z.coerce.boolean().default(true),
});

export async function salvarEntidade(u: Usuario, d: z.infer<typeof EntidadeForm>) {
  exigirCadastro(u, "cad.entidades", d.id ? "alterar" : "incluir");
  try {
    await transaction(async c=>{
      const anterior=d.id?(await c.query("SELECT cnpj,ativa,confirmada_em FROM entidades WHERE id=$1 FOR UPDATE",[d.id])).rows[0]:null;
      if(d.id&&!anterior)throw new ErroCadastro("Entidade não encontrada.");
      const conf=d.confirmar&&!!d.cnpj&&cnpjValido(d.cnpj)&&!!d.natureza_juridica;
      if(d.confirmar&&!conf)throw new ErroCadastro("Confirme CNPJ válido e natureza jurídica.");
      const identidadeMudou=!anterior||anterior.cnpj!==d.cnpj;
      if(d.ativa&&(!anterior?.ativa||identidadeMudou)&&!conf)throw new ErroCadastro("Confirme a identidade fiscal antes de ativar.");
      if(anterior?.cnpj&&identidadeMudou&&(await c.query("SELECT 1 FROM fin_titulos WHERE entidade_id=$1 LIMIT 1",[d.id])).rowCount)throw new ErroCadastro("Entidade com histórico não pode trocar o CNPJ; crie outra entidade.");
      const vals=[d.nome,d.nome_curto,d.tipo,d.cnpj,d.observacoes,d.ativa,d.natureza_juridica,d.endereco,d.representante,conf,u.id];
      const result=d.id?await c.query("UPDATE entidades SET nome=$1,nome_curto=$2,tipo=$3,cnpj=$4,observacoes=$5,ativa=$6,natureza_juridica=$7,endereco=$8,representante=$9,confirmada_em=CASE WHEN $10 THEN now() WHEN cnpj IS DISTINCT FROM $4 THEN NULL ELSE confirmada_em END,confirmada_por=CASE WHEN $10 THEN $11::uuid WHEN cnpj IS DISTINCT FROM $4 THEN NULL ELSE confirmada_por END WHERE id=$12 RETURNING id",[...vals,d.id]):await c.query("INSERT INTO entidades(nome,nome_curto,tipo,cnpj,observacoes,ativa,natureza_juridica,endereco,representante,confirmada_em,confirmada_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $10 THEN now() END,CASE WHEN $10 THEN $11::uuid END) RETURNING id",vals);
      await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",[u.id,d.id?"entidade.alterar":"entidade.incluir",result.rows[0].id,JSON.stringify({cnpj:d.cnpj?"informado":"vazio",tipo:d.tipo,confirmada:conf})]);
    });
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
     WHERE (c.entidade_id IS NULL OR c.entidade_id=ANY($1::uuid[])) ${inativos ? "" : "AND c.ativo"} ORDER BY c.nome`,[await idsEntidades(u)],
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
  const ents=await idsEntidades(u);
  if(d.entidade_id&&!ents.includes(d.entidade_id))throw new ErroCadastro("Entidade fora do acesso.");
  if(d.id){const ant=await one<{entidade_id:string|null}>("SELECT entidade_id FROM centros_custo WHERE id=$1",[d.id]);if(!ant||(ant.entidade_id&&!ents.includes(ant.entidade_id)))throw new ErroCadastro("Centro fora do acesso.");if(ant.entidade_id!==d.entidade_id&&(await one<{usado:boolean}>("SELECT EXISTS(SELECT 1 FROM fin_titulos WHERE centro_custo_id=$1 UNION ALL SELECT 1 FROM lancamentos WHERE centro_custo_id=$1 UNION ALL SELECT 1 FROM fin_orcamento WHERE centro_custo_id=$1 UNION ALL SELECT 1 FROM cmp_pedido_rateios WHERE centro_custo_id=$1) usado",[d.id]))?.usado)throw new ErroCadastro("Centro com histórico não muda de entidade. Crie um novo centro e mantenha o mapeamento.");}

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
  return query<{ chave: string; titulo: string; descricao: string; area: string; resolvida_em: string | null; resolvida_por: string | null; resolucao: string | null; responsavel:string; impacto:string; prazo:string|null; formal:boolean; versao:number; evidencia:string|null; vigencia_inicio:string|null; vigencia_fim:string|null; historico:{versao:number;status:string;decisao:string;evidencia:string;quando:string;autor:string;inicio:string|null;fim:string|null;prazo:string|null}[] }>(
    `WITH dados AS (
      SELECT p.chave,p.titulo,p.descricao,p.area,p.responsavel,p.impacto,p.formal,COALESCE(v.versao,0) versao,
       COALESCE(v.prazo,p.prazo)::text prazo,v.evidencia,v.vigencia_inicio::text vigencia_inicio,v.vigencia_fim::text vigencia_fim,
       CASE WHEN p.formal THEN CASE WHEN v.status='aprovada' THEN to_char(v.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') END ELSE to_char(p.resolvida_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') END resolvida_em,
       CASE WHEN p.formal THEN uv.nome ELSE u.nome END resolvida_por,CASE WHEN p.formal THEN v.decisao ELSE p.resolucao END resolucao,
       COALESCE((SELECT json_agg(json_build_object('versao',h.versao,'status',h.status,'decisao',h.decisao,'evidencia',h.evidencia,'quando',to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI'),'autor',uh.nome,'inicio',h.vigencia_inicio::text,'fim',h.vigencia_fim::text,'prazo',h.prazo::text) ORDER BY h.versao DESC) FROM cfg_decisoes_versoes h JOIN usuarios uh ON uh.id=h.registrado_por WHERE h.chave=p.chave),'[]') historico
       FROM pendencias_configuracao p LEFT JOIN usuarios u ON u.id=p.resolvida_por
       LEFT JOIN LATERAL (SELECT * FROM cfg_decisoes_versoes h WHERE h.chave=p.chave ORDER BY h.versao DESC LIMIT 1) v ON true
       LEFT JOIN usuarios uv ON uv.id=v.registrado_por
      ) SELECT * FROM dados ${apenasAbertas?"WHERE resolvida_em IS NULL":""} ORDER BY resolvida_em NULLS FIRST,titulo`);
}
const dataDecisao=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")).transform(v=>v||null);
export const DecisaoFormal=z.object({versao:z.coerce.number().int().min(0),status:z.enum(["pendente","aprovada"]),evidencia:z.string().trim().min(5).max(1000),inicio:dataDecisao,fim:dataDecisao,prazo:dataDecisao}).superRefine((d,ctx)=>{if(d.status==="aprovada"&&!d.inicio)ctx.addIssue({code:"custom",message:"Informe a vigência inicial."});if(d.fim&&(!d.inicio||d.fim<d.inicio))ctx.addIssue({code:"custom",message:"Vigência inválida."});});
export async function resolverPendencia(u: Usuario, chave: string, resolucao: string, formal?:z.infer<typeof DecisaoFormal>) {
  if (u.trocar_senha || !permite(u.perfil, "cfg.config", "pendencias")) throw new ErroCadastro("Só o administrador e a presidência registram decisões de configuração.");
  const r = resolucao.trim();
  if (r.length < 5 || r.length>2000) throw new ErroCadastro("Descreva a decisão tomada (5 a 2000 caracteres).");
  await transaction(async (c) => {
    const p=(await c.query("SELECT formal,resolvida_em FROM pendencias_configuracao WHERE chave=$1 FOR UPDATE",[chave])).rows[0];
    if(!p)throw new ErroCadastro("Definição não encontrada.");
    if(p.formal){
      if(!formal)throw new ErroCadastro("Abra Configurações para registrar a evidência, vigência e versão da decisão formal.");
      const atual=Number((await c.query("SELECT COALESCE(MAX(versao),0) v FROM cfg_decisoes_versoes WHERE chave=$1",[chave])).rows[0].v);
      if(formal.versao!==atual)throw new ErroCadastro("A decisão mudou. Atualize a página.");
      await c.query("INSERT INTO cfg_decisoes_versoes(chave,versao,status,decisao,evidencia,vigencia_inicio,vigencia_fim,prazo,registrado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[chave,atual+1,formal.status,r,formal.evidencia,formal.inicio,formal.fim,formal.prazo,u.id]);
      await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'configuracao.decisao_formal',$2,$3)",[u.id,chave,JSON.stringify({versao:atual+1,status:formal.status})]);
    }else{
      if(p.resolvida_em)throw new ErroCadastro("Esta definição já foi resolvida.");
      await c.query("UPDATE pendencias_configuracao SET resolvida_em=now(),resolvida_por=$2,resolucao=$3 WHERE chave=$1",[chave,u.id,r.slice(0,1000)]);
      await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'configuracao.resolver',$2,$3)",[u.id,chave,JSON.stringify({registrado:true})]);
    }
  });
}

export async function departamentosDoUsuario(u:Usuario){
 exigirCadastro(u,"cad.centros","ver");
 return query<{id:string;nome:string;codigo:string;pai:string|null;entidade_id:string|null}>(`SELECT d.id,d.nome,d.codigo,p.nome pai,d.entidade_id FROM departamentos d LEFT JOIN departamentos p ON p.id=d.pai_id WHERE d.ativo AND (d.entidade_id IS NULL OR d.entidade_id=ANY($1::uuid[])) ORDER BY d.codigo`,[await idsEntidades(u)]);
}
export async function mapearCentroDepartamento(u:Usuario,centro:string,departamento:string,inicio:string,motivo:string){
 exigirCadastro(u,"cad.centros","alterar");
 if(!z.string().uuid().safeParse(centro).success||!z.string().uuid().safeParse(departamento).success||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(inicio)||motivo.trim().length<5)throw new ErroCadastro("Confira centro, departamento, vigência e motivo.");
 const ents=await idsEntidades(u);
 await transaction(async c=>{
 const cc=(await c.query("SELECT entidade_id FROM centros_custo WHERE id=$1 FOR UPDATE",[centro])).rows[0];
 const d=(await c.query("SELECT entidade_id FROM departamentos WHERE id=$1 AND ativo",[departamento])).rows[0];
 if(!cc||!d||(cc.entidade_id&&!ents.includes(cc.entidade_id))||(d.entidade_id&&d.entidade_id!==cc.entidade_id))throw new ErroCadastro("Centro ou departamento fora do escopo.");
 const h=(await c.query("SELECT id,inicio::text inicio FROM cfg_centro_mapeamentos WHERE centro_id=$1 ORDER BY inicio DESC LIMIT 1 FOR UPDATE",[centro])).rows[0];
 if(h&&h.inicio>=inicio)throw new ErroCadastro("A nova vigência deve ser posterior à última.");
 if(h)await c.query("UPDATE cfg_centro_mapeamentos SET fim=$2::date-1 WHERE id=$1",[h.id,inicio]);
 await c.query("INSERT INTO cfg_centro_mapeamentos(centro_id,departamento_id,inicio,motivo,criado_por) VALUES($1,$2,$3,$4,$5)",[centro,departamento,inicio,motivo.trim(),u.id]);
 await c.query("INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'centro.mapear_departamento',$2,$3)",[u.id,centro,JSON.stringify({departamento,inicio})]);
 });
}
export async function historicoCentroDepartamento(u:Usuario){
 exigirCadastro(u,"cad.centros","ver");
 return query<{centro_id:string;nome:string;inicio:string;fim:string|null;motivo:string}>(`SELECT h.centro_id,d.nome,h.inicio::text inicio,h.fim::text fim,h.motivo FROM cfg_centro_mapeamentos h JOIN departamentos d ON d.id=h.departamento_id JOIN centros_custo c ON c.id=h.centro_id WHERE c.entidade_id IS NULL OR c.entidade_id=ANY($1::uuid[]) ORDER BY h.inicio DESC`,[await idsEntidades(u)]);
}
