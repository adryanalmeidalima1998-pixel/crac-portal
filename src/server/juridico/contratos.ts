import { dataValida } from "@/lib/rh";
import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { one, query, transaction } from "../db";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { proximoNumero } from "../numeracao";
import { gravacaoLiberada, inserirTitulo, ErroFinanceiro } from "../finance/titulos";
import { modeloDemonstracao, preencherModelo } from "./documentos";
import { sincronizarContratoAssinado } from "../comercial/crm";
import { conferirEntidadeLocacao, vincularLocacaoNaTransacao } from "../patrimonio/imoveis";
import { ErroPatrimonio } from "../patrimonio/comum";
import { ErroFutebol, vincularContratoNaTransacao } from "../futebol/elenco";
import { hojeBR } from "@/lib/periodo";
import { elaboraTipo, permite } from "@/lib/permissoes";
import { competenciaDe } from "@/lib/finance/titulos";
import {
  CONDICOES, ESPECIES, PERIODICIDADE, condicaoAtendida, cronograma, dataBR, extenso, moedaBR, planoAditivo, planoDistrato, podeAcaoContrato, situacaoVigencia,
  type AcaoContrato, type Condicao, type Especie, type ParcelaAtual, type StatusContrato,
} from "@/lib/juridico/contratos";

export class ErroContrato extends Error {}
const UUID = /^[0-9a-f-]{36}$/i;
const hoje = () => hojeBR().iso;

export type Tipo = {
  id: string; codigo: string; nome: string; financeiro: "receber" | "pagar" | "nenhum"; condicao_ativacao: Condicao; regra_aditivo: "substituir_abertas" | "somar_novas";
  modulo: string; papel_clube: string; papel_parte: string; natureza_id: string | null; centro_custo_id: string | null; ativo: boolean;
};
export const listarTipos = () => query<Tipo>("SELECT * FROM jur_tipos ORDER BY nome");
const tipoPorId = async (c: PoolClient, id: string) => (await c.query<Tipo>("SELECT * FROM jur_tipos WHERE id = $1", [id])).rows[0];

async function historico(c: PoolClient, u: Usuario, id: string, acao: string, de: string | null, para: string | null, motivo: string | null, detalhes: object = {}, chave: string | null = null, versao: number | null = null) {
  await c.query("INSERT INTO jur_historico (contrato_id, acao, de_status, para_status, versao, motivo, detalhes, chave, usuario_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [id, acao, de, para, versao, motivo, JSON.stringify(detalhes), chave, u.id]);
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, (SELECT numero FROM jur_contratos WHERE id = $3), $4)",
    [u.id, `contrato.${acao}`, id, JSON.stringify({ de, para, motivo, versao, ...detalhes })]);
}

// ---------------------------------------------------------------- entrada

const opc = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const dataOpc = data.optional().nullable().or(z.literal("")).transform((v) => v || null);
export const ContratoEntrada = z.object({
  especie: z.enum(["contrato", "aditivo", "distrato"]).default("contrato"),
  contrato_pai_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  tipo_id: z.string().uuid("Escolha o tipo de contrato."),
  entidade_id: z.string().uuid("Escolha a entidade."),
  partes: z.array(z.object({
    parceiro_id: z.string().uuid("Escolha a parte."),
    papel: z.string().trim().min(3, "Informe o papel da parte.").max(40),
    representante: opc(160),
  })).min(1, "Selecione ao menos uma parte cadastrada.").max(10),
  objeto: z.string().trim().min(5, "Descreva o objeto.").max(4000),
  vigencia_inicio: data,
  vigencia_fim: dataOpc,
  data_efeito: dataOpc,
  valor_total: z.coerce.number().min(0).max(999_999_999).default(0),
  parcelas_qtd: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(1).max(360)]).optional().transform((v) => (typeof v === "number" ? v : null)),
  primeiro_vencimento: dataOpc,
  intervalo_meses: z.coerce.number().int().refine((v) => [1, 2, 3, 6, 12].includes(v), "Periodicidade inválida.").default(1),
  forma_pagamento: opc(300), reajuste: opc(300), foro: opc(120), clausulas_especificas: opc(20000),
  natureza_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  centro_custo_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  oportunidade_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  imovel_id: z.string().uuid().optional().nullable().or(z.literal("")).transform((v) => v || null),
  atleta_id: z.union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().positive()]).optional().transform((v) => (typeof v === "number" ? v : null)),
  chave_envio: z.string().uuid(),
});
export type ContratoEntrada = z.infer<typeof ContratoEntrada>;

function conferirEntrada(d: ContratoEntrada, tipo: Tipo) {
  if (d.vigencia_fim && d.vigencia_fim < d.vigencia_inicio) return "O fim da vigência é anterior ao início.";
  if (d.especie !== "contrato" && !d.data_efeito) return "Informe a data de efeito do aditivo ou do distrato.";
  if (tipo.financeiro !== "nenhum" && d.especie === "contrato") {
    if (!(d.valor_total > 0)) return "Informe o valor total do contrato.";
    if (!d.parcelas_qtd || !d.primeiro_vencimento) return "Informe a quantidade de parcelas e o primeiro vencimento.";
  }
  if (d.especie === "aditivo" && d.valor_total > 0 && (!d.parcelas_qtd || !d.primeiro_vencimento)) return "Aditivo com valor: informe parcelas e primeiro vencimento do novo cronograma.";
  if (d.parcelas_qtd && d.valor_total > 0) {
    try { cronograma(d.valor_total, d.parcelas_qtd, d.primeiro_vencimento ?? d.vigencia_inicio, d.intervalo_meses); } catch (e) { return (e as Error).message; }
  }
  return null;
}

async function gravarPartes(c: PoolClient, id: string, partes: ContratoEntrada["partes"]) {
  const ids = [...new Set(partes.map((p) => p.parceiro_id))];
  if (ids.length !== partes.length) throw new ErroContrato("A mesma parte aparece duas vezes.");
  const ok = await c.query("SELECT 1 FROM parceiros WHERE id = ANY($1::uuid[]) AND ativo", [ids]);
  if ((ok.rowCount ?? 0) < ids.length) throw new ErroContrato("Parte inativa ou fora do cadastro de parceiros.");
  await c.query("DELETE FROM jur_partes WHERE contrato_id = $1", [id]);
  for (const [i, p] of partes.entries())
    await c.query("INSERT INTO jur_partes (contrato_id, ordem, parceiro_id, papel, representante) VALUES ($1,$2,$3,$4,$5)", [id, i + 1, p.parceiro_id, p.papel, p.representante]);
}

export type ArquivoAnexo = { nome: string; mime: string; bytes: Buffer; descricao: string | null };
export async function lerArquivos(arquivos: File[]): Promise<ArquivoAnexo[]> {
  const out: ArquivoAnexo[] = [];
  for (const a of arquivos.filter((x) => x && x.size)) {
    if (a.size > 5 * 1024 * 1024) throw new ErroContrato(`${a.name}: o anexo pode ter até 5 MB.`);
    if (!MIMES.includes(a.type)) throw new ErroContrato(`${a.name}: formatos aceitos são PDF, imagem, Word ou Excel.`);
    out.push({ nome: a.name.slice(0, 200), mime: a.type, bytes: Buffer.from(await a.arrayBuffer()), descricao: null });
  }
  if (out.length > 10) throw new ErroContrato("Até 10 anexos por vez.");
  return out;
}

/** Cria a minuta (contrato, aditivo ou distrato), grava os anexos e gera a versão 1 do documento. Não mexe no financeiro. */
export async function criarContrato(u: Usuario, d: ContratoEntrada, anexos: ArquivoAnexo[] = []) {
  const ents = await idsEntidades(u);
  const r = await transaction(async (c) => {
    const ja = await c.query<{ id: string }>("SELECT id FROM jur_contratos WHERE chave_envio = $1", [d.chave_envio]);
    if (ja.rows[0]) return { id: ja.rows[0].id, repetido: true };
    let pai: { id: string; numero: string; status: StatusContrato; tipo_id: string; entidade_id: string } | undefined;
    if (d.especie !== "contrato") {
      if (!d.contrato_pai_id) throw new ErroContrato("Escolha o contrato inicial.");
      pai = (await c.query("SELECT id, numero, status, tipo_id, entidade_id FROM jur_contratos WHERE id = $1 AND especie = 'contrato' FOR UPDATE", [d.contrato_pai_id])).rows[0];
      if (!pai || !ents.includes(pai.entidade_id)) throw new ErroContrato("Contrato inicial não encontrado.");
      if (pai.status !== "assinado" && pai.status !== "vigente") throw new ErroContrato("Aditivo e distrato só para contrato assinado e não encerrado.");
      if (d.especie === "distrato") {
        const outro = await c.query("SELECT numero FROM jur_contratos WHERE contrato_pai_id = $1 AND especie = 'distrato' AND status <> 'cancelado'", [pai.id]);
        if (outro.rowCount) throw new ErroContrato(`Já existe o distrato ${outro.rows[0].numero} para este contrato.`);
      }
      d = { ...d, tipo_id: pai.tipo_id, entidade_id: pai.entidade_id };
    } else if (d.contrato_pai_id) d = { ...d, contrato_pai_id: null };
    if (!ents.includes(d.entidade_id)) throw new ErroContrato("Entidade fora do seu acesso.");
    const tipo = await tipoPorId(c, d.tipo_id);
    if (!tipo || !tipo.ativo) throw new ErroContrato("Tipo de contrato inativo.");
    if (!elaboraTipo(u.perfil, tipo.modulo)) throw new ErroContrato("Seu perfil não elabora este tipo de contrato.");
    const erro = conferirEntrada(d, tipo);
    if (erro) throw new ErroContrato(erro);
    let numero: string;
    if (!pai) numero = await proximoNumero(c, "CT", Number(hoje().slice(0, 4)));
    else if (d.especie === "distrato") numero = `${pai.numero}-D`;
    else {
      const n = (await c.query<{ n: number }>("SELECT COUNT(*)::int n FROM jur_contratos WHERE contrato_pai_id = $1 AND especie = 'aditivo'", [pai.id])).rows[0].n;
      numero = `${pai.numero}-A${n + 1}`;
    }
    const ins = await c.query<{ id: string }>(
      `INSERT INTO jur_contratos (numero, especie, contrato_pai_id, tipo_id, entidade_id, objeto, vigencia_inicio, vigencia_fim, data_efeito, valor_total, parcelas_qtd,
         primeiro_vencimento, intervalo_meses, forma_pagamento, reajuste, foro, clausulas_especificas, natureza_id, centro_custo_id, criado_por, chave_envio,
         ativacao_situacao)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
      [numero, d.especie, d.contrato_pai_id, d.tipo_id, d.entidade_id, d.objeto, d.vigencia_inicio, d.vigencia_fim, d.data_efeito, d.valor_total, d.parcelas_qtd,
        d.primeiro_vencimento, d.intervalo_meses, d.forma_pagamento, d.reajuste, d.foro, d.clausulas_especificas, d.natureza_id ?? tipo.natureza_id, d.centro_custo_id ?? tipo.centro_custo_id,
        u.id, d.chave_envio, tipo.financeiro === "nenhum" ? "sem_financeiro" : "nao_ativado"]);
    const id = ins.rows[0].id;
    await gravarPartes(c, id, d.partes);
    await historico(c, u, id, "criar", null, "rascunho", null, { especie: d.especie, pai: pai?.numero ?? null });
    if (pai) await historico(c, u, pai.id, d.especie === "aditivo" ? "aditivo_criado" : "distrato_criado", pai.status, pai.status, null, { numero });
    for (const a of anexos)
      await c.query("INSERT INTO jur_anexos (contrato_id, versao, nome, descricao, mime, tamanho, conteudo, enviado_por) VALUES ($1,1,$2,$3,$4,$5,$6,$7)",
        [id, a.nome, a.descricao, a.mime, a.bytes.length, a.bytes, u.id]);
    await gerarVersaoNaTransacao(c, u, id, "Versão inicial");
    if (d.imovel_id && d.especie === "contrato") {
      // Minuta de locação aberta pelo imóvel (CRAC Propriedades): a locação nasce ligada a este contrato,
      // com a parte contratante da entidade configurada e a direção (pagar/receber) do tipo.
      try {
        await conferirEntidadeLocacao(d.entidade_id);
        await vincularLocacaoNaTransacao(c, u, d.imovel_id, id);
      } catch (e) {
        if (e instanceof ErroPatrimonio) throw new ErroContrato(e.message);
        throw e;
      }
    }
    if (d.atleta_id && d.especie === "contrato") {
      // Minuta aberta pela ficha do atleta (Futebol): o contrato fica ligado a ele (registro de origem).
      try { await vincularContratoNaTransacao(c, u, d.atleta_id, id); } catch (e) {
        if (e instanceof ErroFutebol) throw new ErroContrato(e.message);
        throw e;
      }
    }
    if (d.oportunidade_id && d.especie === "contrato") {
      // Minuta gerada a partir de uma oportunidade do CRM: fica vinculada a ela (do mesmo parceiro, sem contrato ainda).
      const o = await c.query<{ id: string }>(
        "UPDATE com_oportunidades SET contrato_id = $2, etapa = CASE WHEN etapa IN ('prospeccao','contato','proposta') THEN 'negociacao' ELSE etapa END, atualizado_em = now() WHERE id = $1 AND contrato_id IS NULL AND parceiro_id = $3 AND entidade_id = $4 RETURNING id",
        [d.oportunidade_id, id, d.partes[0].parceiro_id, d.entidade_id]);
      if (o.rows[0]) await c.query("INSERT INTO com_historico (oportunidade_id, acao, alteracoes, usuario_id) VALUES ($1, 'minuta_gerada', $2, $3)", [o.rows[0].id, JSON.stringify({ contrato: numero }), u.id]);
    }
    return { id, repetido: false };
  });
  return r;
}

export async function atualizarContrato(u: Usuario, id: string, d: ContratoEntrada, comentario: string | null) {
  await transaction(async (c) => {
    const k = await travar(c, u, id);
    const x = podeAcaoContrato("editar", u, k, elaboraTipo(u.perfil, k.modulo));
    if (!x.ok) throw new ErroContrato(x.motivo);
    const tipo = await tipoPorId(c, k.tipo_id);
    const dd = { ...d, especie: k.especie, tipo_id: k.tipo_id, entidade_id: k.especie === "contrato" ? d.entidade_id : k.entidade_id };
    const erro = conferirEntrada(dd, tipo);
    if (erro) throw new ErroContrato(erro);
    if (!(await idsEntidades(u)).includes(dd.entidade_id)) throw new ErroContrato("Entidade fora do seu acesso.");
    await c.query(
      `UPDATE jur_contratos SET entidade_id=$2, objeto=$3, vigencia_inicio=$4, vigencia_fim=$5, data_efeito=$6, valor_total=$7, parcelas_qtd=$8, primeiro_vencimento=$9,
         intervalo_meses=$10, forma_pagamento=$11, reajuste=$12, foro=$13, clausulas_especificas=$14, natureza_id=$15, centro_custo_id=$16, atualizado_em=now() WHERE id=$1`,
      [id, dd.entidade_id, dd.objeto, dd.vigencia_inicio, dd.vigencia_fim, dd.data_efeito, dd.valor_total, dd.parcelas_qtd, dd.primeiro_vencimento, dd.intervalo_meses,
        dd.forma_pagamento, dd.reajuste, dd.foro, dd.clausulas_especificas, dd.natureza_id ?? tipo.natureza_id, dd.centro_custo_id ?? tipo.centro_custo_id]);
    await gravarPartes(c, id, dd.partes);
    await historico(c, u, id, "editar", k.status, k.status, null);
    await gerarVersaoNaTransacao(c, u, id, comentario ?? "Alteração do rascunho");
  });
}

// ---------------------------------------------------------------- documento

/** Modelo em uso para o tipo: o do jurídico (mais recente ativo) ou o de demonstração (gerado uma vez e guardado). */
async function modeloEmUso(c: PoolClient, tipo: Tipo) {
  const j = (await c.query<{ id: string; arquivo: Buffer }>(
    "SELECT id, arquivo FROM jur_modelos WHERE tipo_id = $1 AND origem = 'juridico' AND ativo ORDER BY versao DESC LIMIT 1", [tipo.id])).rows[0];
  if (j) return { ...j, origem: "juridico" as const };
  let d = (await c.query<{ id: string; arquivo: Buffer }>("SELECT id, arquivo FROM jur_modelos WHERE tipo_id = $1 AND origem = 'demonstracao' ORDER BY versao DESC LIMIT 1", [tipo.id])).rows[0];
  if (!d) {
    const arquivo = await modeloDemonstracao(tipo);
    d = (await c.query<{ id: string; arquivo: Buffer }>(
      `INSERT INTO jur_modelos (tipo_id, origem, nome, versao, arquivo) VALUES ($1, 'demonstracao', $2, 1, $3)
       ON CONFLICT (tipo_id, origem, versao) DO UPDATE SET nome = EXCLUDED.nome RETURNING id, arquivo`,
      [tipo.id, `Demonstração · ${tipo.nome}`, arquivo])).rows[0];
  }
  return { ...d, origem: "demonstracao" as const };
}

const TITULO_ESPECIE: Record<Especie, (t: Tipo) => string> = {
  contrato: (t) => `CONTRATO DE ${t.nome.toUpperCase()}`,
  aditivo: (t) => `TERMO ADITIVO AO CONTRATO DE ${t.nome.toUpperCase()}`,
  distrato: (t) => `TERMO DE DISTRATO DO CONTRATO DE ${t.nome.toUpperCase()}`,
};

const docFmt = (d: string | null) => !d ? "não informado" : d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

/** Dados do modelo de Word (os nomes seguem CAMPOS_MODELO). */
export async function dadosDoModelo(c: PoolClient, id: string, versao: number) {
  const k = (await c.query(
    `SELECT k.*, e.nome clube_nome, e.cnpj clube_cnpj, p.numero pai_numero, to_char(k.vigencia_inicio,'YYYY-MM-DD') vi, to_char(k.vigencia_fim,'YYYY-MM-DD') vf,
            to_char(k.data_efeito,'YYYY-MM-DD') de, to_char(k.primeiro_vencimento,'YYYY-MM-DD') pv, k.valor_total::float vt
     FROM jur_contratos k JOIN entidades e ON e.id = k.entidade_id LEFT JOIN jur_contratos p ON p.id = k.contrato_pai_id WHERE k.id = $1`, [id])).rows[0];
  const tipo = await tipoPorId(c, k.tipo_id);
  const partes = (await c.query<{ nome: string; documento: string | null; papel: string; representante: string | null; cidade: string | null; uf: string | null }>(
    `SELECT pa.nome, pa.documento, jp.papel, jp.representante, pa.cidade, pa.uf FROM jur_partes jp JOIN parceiros pa ON pa.id = jp.parceiro_id WHERE jp.contrato_id = $1 ORDER BY jp.ordem`, [id])).rows;
  const anexos = (await c.query<{ nome: string; descricao: string | null }>("SELECT nome, descricao FROM jur_anexos WHERE contrato_id = $1 ORDER BY criado_em", [id])).rows;
  const vt: number = k.vt;
  const parc = k.parcelas_qtd && vt > 0 ? cronograma(vt, k.parcelas_qtd, k.pv ?? k.vi, k.intervalo_meses) : [];
  return {
    numero: k.numero, versao, situacao_documento: "MINUTA · RASCUNHO PARA REVISÃO", tipo: tipo.nome, especie: ESPECIES[k.especie as Especie],
    especie_titulo: TITULO_ESPECIE[k.especie as Especie](tipo), contrato_inicial: k.pai_numero ?? "", data_efeito: dataBR(k.de),
    clube_nome: k.clube_nome, clube_cnpj: k.clube_cnpj ? docFmt(k.clube_cnpj) : "a informar", clube_papel: tipo.papel_clube,
    parte_nome: partes[0]?.nome ?? "", parte_documento: docFmt(partes[0]?.documento ?? null), parte_papel: partes[0]?.papel ?? tipo.papel_parte,
    partes: partes.map((p) => ({ nome: p.nome, documento: docFmt(p.documento), papel: p.papel, representante: p.representante ?? "", endereco: [p.cidade, p.uf].filter(Boolean).join("/") })),
    objeto: k.objeto, vigencia_inicio: dataBR(k.vi), vigencia_fim: k.vf ? dataBR(k.vf) : "prazo indeterminado",
    valor_total: moedaBR(vt), valor_total_extenso: extenso(vt), parcelas_qtd: k.parcelas_qtd ?? 0,
    valor_parcela: parc.length ? (new Set(parc.map((x) => x.valor)).size === 1 ? moedaBR(parc[0].valor) : `${moedaBR(parc[1]?.valor ?? parc[0].valor)} (a primeira de ${moedaBR(parc[0].valor)})`) : moedaBR(0),
    primeiro_vencimento: dataBR(k.pv), periodicidade: PERIODICIDADE[k.intervalo_meses] ?? "mensal", forma_pagamento: k.forma_pagamento ?? "a combinar",
    reajuste: k.reajuste ?? "Sem reajuste previsto.", foro: k.foro ?? "Catalão/GO", clausulas_especificas: k.clausulas_especificas ?? "Não há.",
    anexos, cidade: "Catalão/GO", data_geracao: dataBR(hoje()),
  };
}

async function gerarVersaoNaTransacao(c: PoolClient, u: Usuario, id: string, comentario: string | null) {
  const k = (await c.query<{ versao_atual: number; tipo_id: string }>("SELECT versao_atual, tipo_id FROM jur_contratos WHERE id = $1 FOR UPDATE", [id])).rows[0];
  const versao = k.versao_atual + 1;
  const tipo = await tipoPorId(c, k.tipo_id);
  const modelo = await modeloEmUso(c, tipo);
  const dados = await dadosDoModelo(c, id, versao);
  let docx: Buffer;
  try { docx = preencherModelo(modelo.arquivo, dados); } catch (e) { throw new ErroContrato((e as Error).message); }
  await c.query("INSERT INTO jur_versoes (contrato_id, versao, dados, modelo_id, modelo_origem, docx, comentario, gerado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    [id, versao, JSON.stringify(dados), modelo.id, modelo.origem, docx, comentario?.slice(0, 1000) ?? null, u.id]);
  await c.query("UPDATE jur_contratos SET versao_atual = $2, atualizado_em = now() WHERE id = $1", [id, versao]);
  await historico(c, u, id, "gerar_versao", null, null, comentario, { modelo: modelo.origem }, null, versao);
  return versao;
}

/** Nova versão do documento a partir dos dados atuais (só em rascunho). */
export async function gerarVersao(u: Usuario, id: string, comentario: string | null) {
  return transaction(async (c) => {
    const k = await travar(c, u, id);
    const x = podeAcaoContrato("editar", u, k, elaboraTipo(u.perfil, k.modulo));
    if (!x.ok) throw new ErroContrato(x.motivo);
    return gerarVersaoNaTransacao(c, u, id, comentario);
  });
}

// ---------------------------------------------------------------- fluxo

type Travado = { id: string; numero: string; especie: Especie; contrato_pai_id: string | null; tipo_id: string; entidade_id: string; status: StatusContrato; criado_por: string;
  versao_atual: number; modulo: string; vigencia_inicio: string; vigencia_fim: string | null; ativacao_situacao: string };
async function travar(c: PoolClient, u: Usuario, id: string): Promise<Travado> {
  if (!UUID.test(id)) throw new ErroContrato("Contrato não encontrado.");
  const k = (await c.query<Travado>(
    `SELECT k.id, k.numero, k.especie, k.contrato_pai_id, k.tipo_id, k.entidade_id, k.status, k.criado_por, k.versao_atual, t.modulo,
            to_char(k.vigencia_inicio,'YYYY-MM-DD') vigencia_inicio, to_char(k.vigencia_fim,'YYYY-MM-DD') vigencia_fim, k.ativacao_situacao
     FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id WHERE k.id = $1 FOR UPDATE OF k`, [id])).rows[0];
  if (!k || !(await idsEntidades(u)).includes(k.entidade_id)) throw new ErroContrato("Contrato não encontrado.");
  return k;
}

const PARA: Record<AcaoContrato, StatusContrato | null> = {
  editar: null, enviar_revisao: "em_revisao", devolver: "rascunho", revisar: "revisado", aprovar: "aprovado", assinar: "assinado", cancelar: "cancelado",
};

/**
 * Executa uma etapa do fluxo. A mesma confirmação reenviada (chave) não grava de novo. Na assinatura:
 * contrato tenta a ativação financeira; aditivo e distrato aplicam-se ao contrato inicial.
 */
export async function executarAcao(u: Usuario, id: string, acao: Exclude<AcaoContrato, "editar">, o: { motivo?: string | null; data_assinatura?: string | null; chave?: string | null } = {}) {
  const motivo = (o.motivo ?? "").trim() || null;
  if ((acao === "devolver" || acao === "cancelar") && (!motivo || motivo.length < 5)) throw new ErroContrato("Explique o motivo.");
  return transaction(async (c) => {
    const k = await travar(c, u, id);
    if (o.chave && (await c.query("SELECT 1 FROM jur_historico WHERE chave = $1", [o.chave])).rowCount) return { repetido: true, ativacao: null };
    const x = podeAcaoContrato(acao, u, k, elaboraTipo(u.perfil, k.modulo));
    if (!x.ok) throw new ErroContrato(x.motivo);
    const para = PARA[acao]!;
    const extra: string[] = [];
    const params: unknown[] = [id, para];
    if (acao === "revisar") { params.push(k.versao_atual); extra.push(`versao_revisada = $${params.length}`); }
    if (acao === "assinar") {
      const da = o.data_assinatura;
      if(process.env.NODE_ENV==="production"&&!(await c.query("SELECT 1 FROM jur_envelopes a JOIN gov_processos g ON g.id=a.id WHERE a.contrato=$1 AND a.versao=$2 AND a.estado='validado' AND g.dados->>'data'=$3",[id,k.versao_atual,da])).rowCount)throw new ErroContrato("Valide o PDF assinado e a trilha desta versão em Processos.")
      if (!da || !/^\d{4}-\d{2}-\d{2}$/.test(da)) throw new ErroContrato("Informe a data da assinatura.");
      if (da > hoje()) throw new ErroContrato("A data da assinatura não pode ser futura.");
      params.push(da); extra.push(`data_assinatura = $${params.length}`);
    }
    await c.query(`UPDATE jur_contratos SET status = $2, atualizado_em = now() ${extra.map((e) => ", " + e).join("")} WHERE id = $1`, params);
    await historico(c, u, id, acao, k.status, para, motivo, acao === "assinar" ? { data_assinatura: o.data_assinatura } : {}, o.chave ?? null, k.versao_atual);
    let ativacao: unknown = null;
    if (acao === "assinar") {
      if (k.especie === "contrato") {
        ativacao = await ativarNaTransacao(c, u, id, { manual: false, silencioso: true });
        await sincronizarContratoAssinado(c, u, id);
      }
      else ativacao = await aplicarNoInicial(c, u, k);
    }
    return { repetido: false, ativacao };
  });
}

// ---------------------------------------------------------------- ativação financeira

type ResultadoAtivacao = { situacao: string; titulo: string | null; parcelas_criadas: number; reaproveitadas: number; motivo: string | null };

/** Ativação pelo financeiro (manual ou reprocessamento). Idempotente: reaproveita título e parcelas. */
export async function ativarContrato(u: Usuario, id: string) {
  if (!permite(u.perfil, "jur.contratos", "ativar")) throw new ErroContrato("A ativação financeira é feita pelo financeiro ou pela presidência.");
  return transaction(async (c) => {
    await travar(c, u, id);
    return ativarNaTransacao(c, u, id, { manual: true, silencioso: false });
  });
}

async function parcelasDoTitulo(c: PoolClient, tituloId: string): Promise<(ParcelaAtual & { origem: string | null })[]> {
  return (await c.query(
    `SELECT p.id, p.numero, to_char(p.vencimento,'YYYY-MM-DD') vencimento, p.valor::float valor, p.origem_contrato_id origem,
            COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = p.id AND b.estornada_em IS NULL), 0)::float baixado
     FROM fin_parcelas p WHERE p.titulo_id = $1 ORDER BY p.numero FOR UPDATE OF p`, [tituloId])).rows;
}

async function ativarNaTransacao(c: PoolClient, u: Usuario, id: string, o: { manual: boolean; silencioso: boolean }): Promise<ResultadoAtivacao> {
  const k = (await c.query(
    `SELECT k.*, to_char(k.vigencia_inicio,'YYYY-MM-DD') vi, to_char(k.primeiro_vencimento,'YYYY-MM-DD') pv, k.valor_total::float vt FROM jur_contratos k WHERE k.id = $1`, [id])).rows[0];
  if (k.especie !== "contrato") throw new ErroContrato("Aditivo e distrato são aplicados pelo contrato inicial.");
  const tipo = await tipoPorId(c, k.tipo_id);
  const sair = async (situacao: string, motivo: string | null): Promise<ResultadoAtivacao> => {
    if (situacao !== k.ativacao_situacao) await c.query("UPDATE jur_contratos SET ativacao_situacao = $2 WHERE id = $1", [id, situacao]);
    return { situacao, titulo: null, parcelas_criadas: 0, reaproveitadas: 0, motivo };
  };
  if ((await c.query("SELECT 1 FROM rh_fechamentos f JOIN gov_processos g ON g.id=f.id WHERE f.contrato=$1 OR g.dados->>'contratoImagem'=$1::uuid::text",[id])).rowCount)return sair("sem_financeiro","Obrigação já atribuída à folha aprovada.")
  if (tipo.financeiro === "nenhum") return sair("sem_financeiro", "Tipo de contrato sem efeito financeiro.");
  const cond = condicaoAtendida(tipo.condicao_ativacao, k.status, k.vi, hoje(), o.manual);
  if (!cond.ok) {
    if (o.silencioso) return sair(k.ativacao_situacao, cond.motivo);
    throw new ErroContrato(cond.motivo!);
  }
  if (!gravacaoLiberada()) {
    await historico(c, u, id, "ativacao_pendente", k.status, k.status, "Gravação financeira em produção aguarda a integração com o sistema oficial.");
    return sair("pendente_integracao", "A gravação financeira em produção aguarda a definição da integração.");
  }
  // Título do contrato: reaproveita o que existir (idempotência), senão cria com as parcelas do cronograma.
  let titulo = (await c.query<{ id: string; numero: string }>(
    "SELECT id, numero FROM fin_titulos WHERE origem_tipo = 'contrato' AND origem_id = $1 AND cancelado_em IS NULL FOR UPDATE", [id])).rows[0];
  let criadas = 0, reaproveitadas = 0;
  if (titulo) {
    reaproveitadas = (await c.query<{ n: number }>("SELECT COUNT(*)::int n FROM fin_parcelas WHERE titulo_id = $1", [titulo.id])).rows[0].n;
  } else {
    const natureza = k.natureza_id ?? tipo.natureza_id;
    const centro = k.centro_custo_id ?? tipo.centro_custo_id;
    if (!natureza || !centro) {
      if (o.silencioso) return sair("nao_ativado", "Falta natureza financeira ou centro de custo no contrato (ou no tipo).");
      throw new ErroContrato("Informe a natureza financeira e o centro de custo do contrato (ou do tipo) antes de ativar.");
    }
    const parte = (await c.query<{ id: string }>("SELECT parceiro_id id FROM jur_partes WHERE contrato_id = $1 ORDER BY ordem LIMIT 1", [id])).rows[0];
    if(!parte||!Number.isInteger(k.parcelas_qtd)||k.parcelas_qtd<1||k.parcelas_qtd>360) {
      const msg="Complete a parte e o cronograma do contrato antes de ativar."
      if(o.silencioso)return sair("nao_ativado",msg)
      throw new ErroContrato(msg)
    }
    const parcelas = cronograma(k.vt, k.parcelas_qtd, k.pv ?? k.vi, k.intervalo_meses);
    try {
      const t = await inserirTitulo(c, u, {
        tipo: tipo.financeiro as "pagar" | "receber", entidade_id: k.entidade_id, parceiro_id: parte.id, natureza_id: natureza, centro_custo_id: centro,
        descricao: `${tipo.nome} · contrato ${k.numero}`.slice(0, 300), documento: k.numero, competencia: competenciaDe(k.vi)!, temporada: null,
        valor_total: k.vt, parcelas, origem_tipo: "contrato", origem_id: id, origem_descricao: `Contrato ${k.numero}`, observacoes: null, chave_envio: randomUUID(),
      });
      titulo = { id: t.id, numero: t.numero };
    } catch (e) {
      if (e instanceof ErroFinanceiro) throw new ErroContrato(e.message);
      throw e;
    }
    await c.query("UPDATE fin_parcelas SET origem_contrato_id = $2 WHERE titulo_id = $1", [titulo.id, id]);
    criadas = parcelas.length;
  }
  const reprocesso = k.ativacao_situacao === "ativado";
  await c.query("UPDATE jur_contratos SET ativacao_situacao = 'ativado', ativado_em = COALESCE(ativado_em, now()), titulo_id = $2 WHERE id = $1", [id, titulo.id]);
  // Aditivos e distrato assinados que ainda não foram aplicados (reprocessar também os aplica, uma vez só).
  const filhos = (await c.query<Travado>(
    `SELECT k.id, k.numero, k.especie, k.contrato_pai_id, k.tipo_id, k.entidade_id, k.status, k.criado_por, k.versao_atual, t.modulo,
            to_char(k.vigencia_inicio,'YYYY-MM-DD') vigencia_inicio, to_char(k.vigencia_fim,'YYYY-MM-DD') vigencia_fim, k.ativacao_situacao
     FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id
     WHERE k.contrato_pai_id = $1 AND k.status IN ('assinado','vigente','encerrado') AND k.ativacao_situacao <> 'ativado' ORDER BY k.data_efeito, k.numero`, [id])).rows;
  for (const f of filhos) await aplicarNoInicial(c, u, f);
  await historico(c, u, id, reprocesso ? "reprocessar_ativacao" : "ativar", k.status, k.status, null,
    { titulo: titulo.numero, parcelas_criadas: criadas, parcelas_reaproveitadas: reaproveitadas, condicao: CONDICOES[tipo.condicao_ativacao as Condicao] });
  return { situacao: "ativado", titulo: titulo.numero, parcelas_criadas: criadas, reaproveitadas, motivo: null };
}

/**
 * Aditivo ou distrato assinado: atualiza o contrato inicial e, se ele já está ativado, as parcelas
 * (pagas ficam; em aberto a partir da data de efeito seguem a regra do tipo). Uma vez só por aditivo.
 */
async function aplicarNoInicial(c: PoolClient, u: Usuario, f: Travado): Promise<unknown> {
  const a = (await c.query(
    `SELECT k.*, to_char(k.data_efeito,'YYYY-MM-DD') de, to_char(k.primeiro_vencimento,'YYYY-MM-DD') pv, to_char(k.vigencia_fim,'YYYY-MM-DD') vf, k.valor_total::float vt
     FROM jur_contratos k WHERE k.id = $1 FOR UPDATE`, [f.id])).rows[0];
  if (a.ativacao_situacao === "ativado") return { aplicado: false, motivo: "Já aplicado." };
  const pai = (await c.query(`SELECT k.*, k.valor_total::float vt FROM jur_contratos k WHERE k.id = $1 FOR UPDATE`, [a.contrato_pai_id])).rows[0];
  const tipo = await tipoPorId(c, pai.tipo_id);
  if (a.especie === "aditivo" && a.vf) await c.query("UPDATE jur_contratos SET vigencia_fim = $2, atualizado_em = now() WHERE id = $1", [pai.id, a.vf]);
  if (a.especie === "distrato") {
    await c.query("UPDATE jur_contratos SET status = 'distratado', vigencia_fim = LEAST(COALESCE(vigencia_fim, $2::date), $2::date), atualizado_em = now() WHERE id = $1", [pai.id, a.de]);
    await historico(c, u, pai.id, "distratado", pai.status, "distratado", null, { distrato: a.numero, data_efeito: a.de });
  }
  if (pai.ativacao_situacao !== "ativado" || !pai.titulo_id) {
    // Contrato inicial ainda sem financeiro: o aditivo fica para quando ele for ativado.
    if (a.especie === "distrato") await c.query("UPDATE jur_contratos SET ativacao_situacao = 'ativado', ativado_em = now() WHERE id = $1", [a.id]);
    await historico(c, u, pai.id, `${a.especie}_registrado`, pai.status, pai.status, null, { numero: a.numero, financeiro: "contrato inicial ainda não ativado" });
    return { aplicado: false, motivo: "Contrato inicial ainda não ativado no financeiro." };
  }
  const atuais = await parcelasDoTitulo(c, pai.titulo_id);
  let detalhe: object;
  if (a.especie === "aditivo") {
    const novas = a.vt > 0 ? cronograma(a.vt, a.parcelas_qtd, a.pv ?? a.de, a.intervalo_meses) : [];
    const plano = planoAditivo(atuais, a.de, novas, tipo.regra_aditivo);
    if (!(plano.total > 0)) throw new ErroContrato("O aditivo deixaria o contrato sem valor. Use um distrato.");
    for (const p of plano.remover) await c.query("DELETE FROM fin_parcelas WHERE id = $1", [p.id]);
    let n = Math.max(0, ...atuais.map((p) => p.numero));
    for (const p of plano.inserir)
      await c.query("INSERT INTO fin_parcelas (titulo_id, numero, vencimento, valor, origem_contrato_id) VALUES ($1,$2,$3,$4,$5)", [pai.titulo_id, ++n, p.vencimento, p.valor, a.id]);
    await c.query("UPDATE fin_titulos SET valor_total = $2, atualizado_em = now() WHERE id = $1", [pai.titulo_id, plano.total]);
    detalhe = { aditivo: a.numero, removidas: plano.remover.map((p) => ({ numero: p.numero, vencimento: p.vencimento, valor: p.valor })), novas: plano.inserir.length, valor_titulo: plano.total };
  } else {
    const plano = planoDistrato(atuais, a.de);
    for (const p of plano.remover) await c.query("DELETE FROM fin_parcelas WHERE id = $1", [p.id]);
    if (plano.manter.length === 0) {
      await c.query("UPDATE fin_titulos SET cancelado_em = now(), cancelado_por = $2, motivo_cancelamento = $3, atualizado_em = now() WHERE id = $1",
        [pai.titulo_id, u.id, `Distrato ${a.numero}`]);
    } else await c.query("UPDATE fin_titulos SET valor_total = $2, atualizado_em = now() WHERE id = $1", [pai.titulo_id, plano.total]);
    detalhe = { distrato: a.numero, removidas: plano.remover.map((p) => ({ numero: p.numero, vencimento: p.vencimento, valor: p.valor })), titulo_cancelado: plano.manter.length === 0 };
  }
  await c.query("UPDATE jur_contratos SET ativacao_situacao = 'ativado', ativado_em = now(), titulo_id = $2 WHERE id = $1", [a.id, pai.titulo_id]);
  await historico(c, u, pai.id, `${a.especie}_aplicado`, pai.status, a.especie === "distrato" ? "distratado" : pai.status, null, detalhe);
  return { aplicado: true, ...detalhe };
}

/** Contratos assinados cuja condição de ativação passou a valer (ex.: começou a vigência). Para o financeiro rodar (ou um agendamento). */
export async function processarAtivacoes(u: Usuario) {
  if (!permite(u.perfil, "jur.contratos", "ativar")) throw new ErroContrato("A ativação financeira é feita pelo financeiro ou pela presidência.");
  const ents = await idsEntidades(u);
  const ids = await query<{ id: string }>(
    `SELECT k.id FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id
     WHERE k.especie = 'contrato' AND k.status IN ('assinado','vigente') AND k.ativacao_situacao IN ('nao_ativado','pendente_integracao')
       AND t.condicao_ativacao <> 'manual' AND k.entidade_id = ANY($1::uuid[])`, [ents]);
  const out: { id: string; situacao: string; motivo: string | null }[] = [];
  for (const { id } of ids)
    out.push({ id, ...(await transaction(async (c) => { await travar(c, u, id); return ativarNaTransacao(c, u, id, { manual: false, silencioso: true }); })) });
  return out;
}

// ---------------------------------------------------------------- anexos

const MIMES = ["application/pdf", "image/png", "image/jpeg", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
export async function anexar(u: Usuario, id: string, arquivo: File, descricao: string | null) {
  if (!arquivo || !arquivo.size) throw new ErroContrato("Escolha um arquivo.");
  if (arquivo.size > 5 * 1024 * 1024) throw new ErroContrato("O anexo pode ter até 5 MB.");
  if (!MIMES.includes(arquivo.type)) throw new ErroContrato("Formatos aceitos: PDF, imagem, Word ou Excel.");
  const bytes = Buffer.from(await arquivo.arrayBuffer());
  await transaction(async (c) => {
    const k = await travar(c, u, id);
    if (!(await visivelNaTransacao(u, k))) throw new ErroContrato("Contrato não encontrado.");
    if (k.status === "cancelado") throw new ErroContrato("Contrato cancelado não recebe anexos.");
    await c.query("INSERT INTO jur_anexos (contrato_id, versao, nome, descricao, mime, tamanho, conteudo, enviado_por) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [id, Math.max(1, k.versao_atual), arquivo.name.slice(0, 200), descricao?.slice(0, 300) ?? null, arquivo.type, arquivo.size, bytes, u.id]);
    await historico(c, u, id, "anexar", k.status, k.status, null, { arquivo: arquivo.name.slice(0, 200) }, null, k.versao_atual);
  });
}

// ---------------------------------------------------------------- leitura

const veTodos = (u: Usuario) => permite(u.perfil, "jur.contratos", "ver_todas");
async function visivelNaTransacao(u: Usuario, k: { criado_por: string; modulo: string }) {
  return veTodos(u) || k.criado_por === u.id || elaboraTipo(u.perfil, k.modulo);
}

export type LinhaContrato = {
  id: string; numero: string; especie: Especie; pai_numero: string | null; tipo: string; tipo_codigo: string; modulo: string; parte: string | null; objeto: string;
  vigencia_inicio: string; vigencia_fim: string | null; valor_total: number; status: StatusContrato; situacao: StatusContrato; versao_atual: number;
  ativacao_situacao: string; titulo_numero: string | null; proximo_vencimento: string | null; em_aberto: number | null; criado_por: string;
};

export async function listarContratos(u: Usuario, f: { tipo?: string | null; status?: string | null; especie?: string | null; q?: string | null; vencendo?: boolean; minutas?: boolean; vencDe?:string; vencAte?:string }) {
  const ents = await idsEntidades(u);
  if (!ents.length) return [];
  const p: unknown[] = [ents];
  const w = ["k.entidade_id = ANY($1::uuid[])"];
  const add = (sql: string, v: unknown) => { p.push(v); w.push(sql.replaceAll("?", `$${p.length}`)); };
  if (f.tipo && /^[a-z_]+$/.test(f.tipo)) add("t.codigo = ?", f.tipo);
  if (f.status && /^[a-z_]+$/.test(f.status)) add("k.status = ?", f.status);
  if (f.especie && /^[a-z]+$/.test(f.especie)) add("k.especie = ?", f.especie);
  if (f.minutas) w.push("k.status IN ('rascunho','em_revisao','revisado','aprovado')");
  if(f.vencDe&&dataValida(f.vencDe)&&f.vencAte&&dataValida(f.vencAte)&&f.vencDe<=f.vencAte){
    w.push("k.status IN ('assinado','vigente')");add("k.vigencia_fim >= ?::date",f.vencDe);add("k.vigencia_fim <= ?::date",f.vencAte);
  }
  if (f.vencendo) w.push("k.status IN ('assinado','vigente') AND k.vigencia_fim IS NOT NULL AND k.vigencia_fim <= (now() AT TIME ZONE 'America/Sao_Paulo')::date + 60");
  if (f.q?.trim()) add("(k.numero ILIKE ? OR k.objeto ILIKE ? OR EXISTS (SELECT 1 FROM jur_partes jp JOIN parceiros pa ON pa.id = jp.parceiro_id WHERE jp.contrato_id = k.id AND (pa.nome ILIKE ? OR COALESCE(pa.nome_fantasia,'') ILIKE ?)))",
    `%${f.q.trim().replace(/[%_\\]/g, (c) => "\\" + c)}%`);
  const linhas = await query<Omit<LinhaContrato, "situacao">>(
    `SELECT k.id, k.numero, k.especie, pk.numero pai_numero, t.nome tipo, t.codigo tipo_codigo, t.modulo,
            (SELECT COALESCE(pa.nome_fantasia, pa.nome) FROM jur_partes jp JOIN parceiros pa ON pa.id = jp.parceiro_id WHERE jp.contrato_id = k.id ORDER BY jp.ordem LIMIT 1) parte,
            k.objeto, to_char(k.vigencia_inicio,'YYYY-MM-DD') vigencia_inicio, to_char(k.vigencia_fim,'YYYY-MM-DD') vigencia_fim, k.valor_total::float valor_total, k.status,
            k.versao_atual, k.ativacao_situacao, ft.numero titulo_numero, k.criado_por,
            (SELECT to_char(MIN(fp.vencimento),'YYYY-MM-DD') FROM fin_parcelas fp WHERE fp.titulo_id = ft.id
               AND fp.valor > COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = fp.id AND b.estornada_em IS NULL), 0)) proximo_vencimento,
            (SELECT SUM(fp.valor - COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = fp.id AND b.estornada_em IS NULL), 0)) FROM fin_parcelas fp WHERE fp.titulo_id = ft.id)::float em_aberto
     FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id LEFT JOIN jur_contratos pk ON pk.id = k.contrato_pai_id
     LEFT JOIN fin_titulos ft ON ft.id = k.titulo_id AND ft.cancelado_em IS NULL AND k.especie = 'contrato'
     WHERE ${w.join(" AND ")} ORDER BY COALESCE(pk.numero, k.numero) DESC, k.numero LIMIT 1000`, p);
  const h = hoje();
  return linhas
    .filter((l) => veTodos(u) || l.criado_por === u.id || elaboraTipo(u.perfil, l.modulo))
    .map((l) => ({ ...l, situacao: situacaoVigencia(l.status, l.vigencia_inicio, l.vigencia_fim, h) }));
}

type DetalheBase = {
  id: string; numero: string; especie: Especie; contrato_pai_id: string | null; pai_numero: string | null; tipo_id: string; tipo: string; tipo_codigo: string; modulo: string;
  financeiro: "receber" | "pagar" | "nenhum"; condicao_ativacao: Condicao; regra_aditivo: string; papel_clube: string; papel_parte: string; entidade_id: string; entidade: string;
  objeto: string; vigencia_inicio: string; vigencia_fim: string | null; data_efeito: string | null; valor_total: number; parcelas_qtd: number | null; primeiro_vencimento: string | null;
  intervalo_meses: number; forma_pagamento: string | null; reajuste: string | null; foro: string | null; clausulas_especificas: string | null; natureza_id: string | null;
  natureza: string | null; centro_custo_id: string | null; centro: string | null; status: StatusContrato; versao_atual: number; versao_revisada: number | null;
  data_assinatura: string | null; ativacao_situacao: string; ativado_em: string | null; titulo_id: string | null; titulo_numero: string | null; criado_por: string; criador: string; criado_em: string;
};
export type ContratoDetalhe = NonNullable<Awaited<ReturnType<typeof obterContrato>>>;
export async function obterContrato(u: Usuario, id: string) {
  if (!UUID.test(id)) return null;
  const ents = await idsEntidades(u);
  const k = await one<DetalheBase>(
    `SELECT k.id, k.numero, k.especie, k.contrato_pai_id, pk.numero pai_numero, k.tipo_id, t.nome tipo, t.codigo tipo_codigo, t.modulo, t.financeiro, t.condicao_ativacao, t.regra_aditivo,
            t.papel_clube, t.papel_parte, k.entidade_id, e.nome entidade, k.objeto, to_char(k.vigencia_inicio,'YYYY-MM-DD') vigencia_inicio, to_char(k.vigencia_fim,'YYYY-MM-DD') vigencia_fim,
            to_char(k.data_efeito,'YYYY-MM-DD') data_efeito, k.valor_total::float valor_total, k.parcelas_qtd, to_char(k.primeiro_vencimento,'YYYY-MM-DD') primeiro_vencimento,
            k.intervalo_meses, k.forma_pagamento, k.reajuste, k.foro, k.clausulas_especificas, k.natureza_id, nat.nome natureza, k.centro_custo_id, cc.nome centro,
            k.status, k.versao_atual, k.versao_revisada, to_char(k.data_assinatura,'YYYY-MM-DD') data_assinatura, k.ativacao_situacao,
            to_char(k.ativado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') ativado_em, k.titulo_id, ft.numero titulo_numero, k.criado_por, cr.nome criador,
            to_char(k.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') criado_em
     FROM jur_contratos k JOIN jur_tipos t ON t.id = k.tipo_id JOIN entidades e ON e.id = k.entidade_id JOIN usuarios cr ON cr.id = k.criado_por
     LEFT JOIN jur_contratos pk ON pk.id = k.contrato_pai_id LEFT JOIN categorias nat ON nat.id = k.natureza_id LEFT JOIN centros_custo cc ON cc.id = k.centro_custo_id
     LEFT JOIN fin_titulos ft ON ft.id = k.titulo_id
     WHERE k.id = $1 AND k.entidade_id = ANY($2::uuid[])`, [id, ents]);
  if (!k) return null;
  if (!(veTodos(u) || k.criado_por === u.id || elaboraTipo(u.perfil, k.modulo))) return null;
  const [partes, versoes, anexos, hist, filhos, parcelas, atleta] = await Promise.all([
    query<{ ordem: number; parceiro_id: string; nome: string; documento: string | null; papel: string; representante: string | null }>(
      `SELECT jp.ordem, jp.parceiro_id, COALESCE(pa.nome_fantasia, pa.nome) nome, pa.documento, jp.papel, jp.representante
       FROM jur_partes jp JOIN parceiros pa ON pa.id = jp.parceiro_id WHERE jp.contrato_id = $1 ORDER BY jp.ordem`, [id]),
    query<{ versao: number; modelo_origem: string; comentario: string | null; usuario: string | null; quando: string; tamanho: number }>(
      `SELECT v.versao, v.modelo_origem, v.comentario, u.nome usuario, to_char(v.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando, octet_length(v.docx) tamanho
       FROM jur_versoes v LEFT JOIN usuarios u ON u.id = v.gerado_por WHERE v.contrato_id = $1 ORDER BY v.versao DESC`, [id]),
    query<{ id: string; nome: string; descricao: string | null; versao: number; tamanho: number; usuario: string | null; quando: string }>(
      `SELECT a.id, a.nome, a.descricao, a.versao, a.tamanho, u.nome usuario, to_char(a.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
       FROM jur_anexos a LEFT JOIN usuarios u ON u.id = a.enviado_por WHERE a.contrato_id = $1 ORDER BY a.criado_em`, [id]),
    query<{ acao: string; de_status: string | null; para_status: string | null; versao: number | null; motivo: string | null; detalhes: Record<string, unknown>; usuario: string | null; quando: string }>(
      `SELECT h.acao, h.de_status, h.para_status, h.versao, h.motivo, h.detalhes, u.nome usuario, to_char(h.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando
       FROM jur_historico h LEFT JOIN usuarios u ON u.id = h.usuario_id WHERE h.contrato_id = $1 ORDER BY h.id`, [id]),
    query<{ id: string; numero: string; especie: Especie; status: StatusContrato; data_efeito: string | null; valor_total: number; ativacao_situacao: string }>(
      `SELECT id, numero, especie, status, to_char(data_efeito,'YYYY-MM-DD') data_efeito, valor_total::float valor_total, ativacao_situacao
       FROM jur_contratos WHERE contrato_pai_id = $1 ORDER BY criado_em`, [k.especie === "contrato" ? id : k.contrato_pai_id]),
    k.titulo_id && k.especie === "contrato"
      ? query<{ numero: number; vencimento: string; valor: number; baixado: number; origem: string | null }>(
        `SELECT p.numero, to_char(p.vencimento,'YYYY-MM-DD') vencimento, p.valor::float valor, ko.numero origem,
                COALESCE((SELECT SUM(b.valor) FROM fin_baixas b WHERE b.parcela_id = p.id AND b.estornada_em IS NULL), 0)::float baixado
         FROM fin_parcelas p LEFT JOIN jur_contratos ko ON ko.id = p.origem_contrato_id WHERE p.titulo_id = $1 ORDER BY p.vencimento, p.numero`, [k.titulo_id])
      : Promise.resolve([]),
    one<{ id: number; nome: string; parceiro_id: string | null }>(
      `SELECT s.id, s.nome, s.parceiro_id FROM fut_contratos_atleta f JOIN squad s ON s.id = f.atleta_id WHERE f.contrato_id = $1`,
      [k.contrato_pai_id ?? id]),
  ]);
  const acoes: AcaoContrato[] = ["editar", "enviar_revisao", "devolver", "revisar", "aprovar", "assinar", "cancelar"];
  const elabora = elaboraTipo(u.perfil, k.modulo);
  const pode = Object.fromEntries(acoes.map((a) => [a, podeAcaoContrato(a, u, k, elabora).ok])) as Record<AcaoContrato, boolean>;
  const motivo = Object.fromEntries(acoes.map((a) => { const x = podeAcaoContrato(a, u, k, elabora); return [a, x.ok ? null : x.motivo]; })) as Record<AcaoContrato, string | null>;
  const h = hoje();
  const cond = k.especie === "contrato" ? condicaoAtendida(k.condicao_ativacao, k.status, k.vigencia_inicio, h, true) : { ok: false, motivo: null };
  return {
    ...k, situacao: situacaoVigencia(k.status, k.vigencia_inicio, k.vigencia_fim, h), partes, versoes, anexos, historico: hist, filhos, parcelas, atleta, pode, motivo_bloqueio: motivo,
    pode_ativar: k.especie === "contrato" && k.financeiro !== "nenhum" && permite(u.perfil, "jur.contratos", "ativar") && cond.ok,
    pode_aditivo: k.especie === "contrato" && (k.status === "assinado" || k.status === "vigente") && elabora,
    pode_anexar: k.status !== "cancelado",
  };
}

/** Documento de uma versão (Word), se o usuário vê o contrato. */
export async function lerVersao(u: Usuario, id: string, versao: number) {
  const k = await obterContrato(u, id);
  if (!k || !Number.isInteger(versao)) return null;
  const v = await one<{ docx: Buffer; modelo_origem: string }>("SELECT docx, modelo_origem FROM jur_versoes WHERE contrato_id = $1 AND versao = $2", [id, versao]);
  return v ? { ...v, contrato: k } : null;
}

export async function lerAnexo(u: Usuario, id: string, anexoId: string) {
  if (!(await obterContrato(u, id)) || !UUID.test(anexoId)) return null;
  return one<{ nome: string; mime: string; conteudo: Buffer }>("SELECT nome, mime, conteudo FROM jur_anexos WHERE id = $1 AND contrato_id = $2", [anexoId, id]);
}

/** Opções do formulário de minuta. */
export async function opcoesContrato(u: Usuario) {
  const [tipos, parceiros, entidades, naturezas, centros] = await Promise.all([
    listarTipos(),
    query<{ id: string; nome: string; documento: string | null; papeis: string[] }>("SELECT id, COALESCE(nome_fantasia, nome) nome, documento, papeis FROM parceiros WHERE ativo ORDER BY 2"),
    query<{ id: string; nome: string }>("SELECT e.id, e.nome_curto nome FROM entidades e WHERE e.ativa AND e.id = ANY($1::uuid[]) ORDER BY 2", [await idsEntidades(u)]),
    query<{ id: string; nome: string; tipo: string }>("SELECT id, nome, tipo FROM categorias WHERE ativo AND tipo IN ('receita','despesa') ORDER BY nome"),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
  ]);
  return { tipos: tipos.filter((t) => t.ativo && elaboraTipo(u.perfil, t.modulo)), parceiros, entidades, naturezas, centros };
}

export async function pendenciasContratos(u: Usuario) {
  const l = await listarContratos(u, {}).catch(() => [] as LinhaContrato[]);
  const h = hoje();
  const em60 = new Date(Date.parse(`${h}T12:00:00Z`) + 60 * 86400000).toISOString().slice(0, 10);
  return {
    revisar: u.perfil === "juridico" || u.perfil === "admin" ? l.filter((x) => x.status === "em_revisao").length : 0,
    aprovar: u.perfil === "presidencia" || u.perfil === "admin" ? l.filter((x) => x.status === "revisado" && x.criado_por !== u.id).length : 0,
    assinar: u.perfil === "juridico" || u.perfil === "presidencia" || u.perfil === "admin" ? l.filter((x) => x.status === "aprovado").length : 0,
    ativar: permite(u.perfil, "jur.contratos", "ativar") ? l.filter((x) => x.especie === "contrato" && (x.status === "assinado" || x.status === "vigente") && ["nao_ativado", "pendente_integracao"].includes(x.ativacao_situacao)).length : 0,
    vencendo: l.filter((x) => x.especie === "contrato" && (x.situacao === "vigente" || x.situacao === "assinado") && x.vigencia_fim && x.vigencia_fim <= em60).length,
    devolvidos: l.filter((x) => x.status === "rascunho" && x.criado_por === u.id && x.versao_atual > 1).length,
  };
}

// ---------------------------------------------------------------- modelos do jurídico e tipos

export async function enviarModelo(u: Usuario, tipoId: string, arquivo: File, validar: (b: Buffer) => string[]) {
  if (u.perfil !== "juridico" && u.perfil !== "admin") throw new ErroContrato("Só o jurídico envia modelos aprovados.");
  if (!arquivo?.size || !/\.docx$/i.test(arquivo.name)) throw new ErroContrato("Envie o modelo em Word (.docx).");
  if (arquivo.size > 5 * 1024 * 1024) throw new ErroContrato("O modelo pode ter até 5 MB.");
  const bytes = Buffer.from(await arquivo.arrayBuffer());
  let campos: string[];
  try { campos = validar(bytes); } catch (e) { throw new ErroContrato((e as Error).message); }
  return transaction(async (c) => {
    const t = await tipoPorId(c, tipoId);
    if (!t) throw new ErroContrato("Tipo não encontrado.");
    const v = (await c.query<{ n: number }>("SELECT COALESCE(MAX(versao), 0) + 1 n FROM jur_modelos WHERE tipo_id = $1 AND origem = 'juridico'", [tipoId])).rows[0].n;
    await c.query("UPDATE jur_modelos SET ativo = false WHERE tipo_id = $1 AND origem = 'juridico'", [tipoId]);
    await c.query("INSERT INTO jur_modelos (tipo_id, origem, nome, versao, arquivo, enviado_por) VALUES ($1, 'juridico', $2, $3, $4, $5)", [tipoId, arquivo.name.slice(0, 160), v, bytes, u.id]);
    await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'contrato.modelo', $2, $3)", [u.id, t.codigo, JSON.stringify({ versao: v, campos })]);
    return { versao: v, campos };
  });
}

export const listarModelos = () => query<{ id: string; tipo_id: string; tipo: string; origem: string; nome: string; versao: number; ativo: boolean; usuario: string | null; quando: string }>(
  `SELECT m.id, m.tipo_id, t.nome tipo, m.origem, m.nome, m.versao, m.ativo, u.nome usuario, to_char(m.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') quando
   FROM jur_modelos m JOIN jur_tipos t ON t.id = m.tipo_id LEFT JOIN usuarios u ON u.id = m.enviado_por ORDER BY t.nome, m.origem DESC, m.versao DESC`);

export async function arquivoModelo(u: Usuario, id: string) {
  if (u.perfil !== "juridico" && u.perfil !== "admin" && u.perfil !== "presidencia") return null;
  if (!UUID.test(id)) return null;
  return one<{ nome: string; arquivo: Buffer }>("SELECT nome, arquivo FROM jur_modelos WHERE id = $1", [id]);
}

/** Modelo de demonstração de um tipo, gerado agora (para o jurídico baixar e adaptar). */
export async function modeloDemonstracaoDoTipo(codigo: string) {
  const t = await one<Tipo>("SELECT * FROM jur_tipos WHERE codigo = $1", [codigo]);
  return t ? { tipo: t, arquivo: await modeloDemonstracao(t) } : null;
}

export async function salvarTipo(u: Usuario, id: string, d: { condicao_ativacao: Condicao; regra_aditivo: "substituir_abertas" | "somar_novas"; natureza_id: string | null; centro_custo_id: string | null }) {
  if (u.perfil !== "admin" && u.perfil !== "presidencia") throw new ErroContrato("Só a presidência ou o administrador mudam as regras dos tipos.");
  await query("UPDATE jur_tipos SET condicao_ativacao=$2, regra_aditivo=$3, natureza_id=$4, centro_custo_id=$5 WHERE id=$1", [id, d.condicao_ativacao, d.regra_aditivo, d.natureza_id, d.centro_custo_id]);
  await query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, 'contrato.tipo', $2, $3)", [u.id, id, JSON.stringify(d)]);
}
