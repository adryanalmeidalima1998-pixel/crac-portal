import "server-only";
import { z } from "zod";
import type { Usuario } from "./auth";
import { query, one, transaction } from "./db";
import { idsEntidades, entidadesDoUsuario } from "./entidades";
import { listarTemporadas, temporadaAtual } from "./configuracao";
import {
  podeComunicacao,
  aprovaComunicacao,
  CANAIS,
  STATUS_CONTEUDO,
  PROXIMOS,
  type StatusConteudo,
} from "@/lib/comunicacao";
import { dataValida } from "@/lib/rh";
import { arquivoSeguro } from "./rh";
import { hojeBR } from "@/lib/periodo";
import type { PoolClient } from "pg";
export class ErroComunicacao extends Error {}
const exigir = (u: Usuario) => {
  if (!podeComunicacao(u.perfil))
    throw new ErroComunicacao("Sem acesso à comunicação.");
};
const uuid = z.string().uuid(),
  opc = z.union([uuid, z.literal("")]).transform((x) => x || null);
const ts = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/)
  .refine((x) => dataValida(x.slice(0, 10)));
const log = (
  c: PoolClient,
  u: Usuario,
  acao: string,
  id: string,
  detalhes: object,
) =>
  c.query(
    "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",
    [u.id, "comunicacao." + acao, id, JSON.stringify(detalhes)],
  );
export const ConteudoForm = z.object({
  id: opc,
  entidade: uuid,
  temporada: z.coerce.number().int(),
  titulo: z.string().trim().min(3).max(180),
  pauta: z.string().trim().min(3).max(3000),
  canal: z.enum(
    Object.keys(CANAIS) as [keyof typeof CANAIS, ...(keyof typeof CANAIS)[]],
  ),
  previsto: ts,
  responsavel: opc,
  jogo: opc,
  contrapartida: opc,
});
// O mesmo recorte vale no calendário, nas transições e nos anexos.
const escopoEditorial = `($3::boolean OR c.criado_por=$4 OR c.responsavel_id=$4 OR EXISTS(
 SELECT 1 FROM gov_designacoes g WHERE g.entidade=c.entidade_id AND g.usuario=$4
 AND g.funcao=CASE WHEN c.canal='crac_tv' THEN 'crac_tv' ELSE 'marketing' END
 AND g.revogada IS NULL AND current_date BETWEEN g.inicio AND g.fim))`;
async function travar(c: PoolClient, u: Usuario, id: string) {
  const r = (
    await c.query<{
      id: string;
      status: StatusConteudo;
      entidade_id: string;
      temporada: number;
      contrapartida_id: string | null;
      canal: string;
    }>(
      `SELECT id,status,entidade_id,temporada,contrapartida_id,canal FROM com_conteudos c WHERE id=$1 AND entidade_id=ANY($2::uuid[]) AND ${escopoEditorial} FOR UPDATE`,
      [id, await idsEntidades(u), u.perfil !== "comercial", u.id],
    )
  ).rows[0];
  if (!r) throw new ErroComunicacao("Conteúdo não encontrado.");
  return r;
}
export async function salvarConteudo(
  u: Usuario,
  d: z.infer<typeof ConteudoForm>,
) {
  exigir(u);
  if (!(await idsEntidades(u)).includes(d.entidade))
    throw new ErroComunicacao("Entidade fora do acesso.");
  return transaction(async (c) => {
    if (
      !(
        await c.query(
          "SELECT 1 FROM cfg_temporadas WHERE ano=$1 AND $2::timestamp::date BETWEEN inicio AND fim",
          [d.temporada, d.previsto],
        )
      ).rowCount
    )
      throw new ErroComunicacao(
        "Data planejada fora da temporada selecionada.",
      );
    if (
      d.responsavel &&
      !(
        await c.query(
          "SELECT 1 FROM usuarios u WHERE u.id=$1 AND u.ativo AND u.perfil IN ('admin','presidencia','comercial') AND (u.perfil='admin' OR EXISTS(SELECT 1 FROM usuario_entidades ue WHERE ue.usuario_id=u.id AND ue.entidade_id=$2))",
          [d.responsavel, d.entidade],
        )
      ).rowCount
    )
      throw new ErroComunicacao("Responsável não autorizado.");
    if (
      d.jogo &&
      !(
        await c.query(
          "SELECT 1 FROM fut_jogos j JOIN fut_equipes e ON e.id=j.equipe_id JOIN cfg_temporadas t ON t.ano=$3 WHERE j.id=$1 AND e.entidade_id=$2 AND e.codigo='PRO' AND j.data BETWEEN t.inicio AND t.fim",
          [d.jogo, d.entidade, d.temporada],
        )
      ).rowCount
    )
      throw new ErroComunicacao("Jogo fora da entidade ou temporada.");
    if (
      d.contrapartida &&
      !(
        await c.query(
          "SELECT 1 FROM com_contrapartidas p JOIN com_oportunidades o ON o.id=p.oportunidade_id JOIN jur_contratos k ON k.id=o.contrato_id WHERE p.id=$1 AND o.entidade_id=$2 AND o.temporada=$3 AND k.entidade_id=o.entidade_id AND k.status IN ('assinado','vigente') AND p.status<>'cancelada'",
          [d.contrapartida, d.entidade, d.temporada],
        )
      ).rowCount
    )
      throw new ErroComunicacao(
        "Contrapartida precisa estar vinculada a patrocínio contratado na mesma temporada.",
      );
    if (d.id) {
      const v = await travar(c, u, d.id);
      if (
        !["pauta", "producao"].includes(v.status) ||
        v.entidade_id !== d.entidade ||
        v.temporada !== d.temporada
      )
        throw new ErroComunicacao(
          "Somente pauta ou produção podem ser editadas. Retorne para produção antes de alterar.",
        );
      await c.query(
        "UPDATE com_conteudos SET titulo=$2,pauta=$3,canal=$4,previsto=$5,responsavel_id=$6,jogo_id=$7,contrapartida_id=$8,atualizado_em=now() WHERE id=$1",
        [
          d.id,
          d.titulo,
          d.pauta,
          d.canal,
          d.previsto,
          d.responsavel,
          d.jogo,
          d.contrapartida,
        ],
      );
      await log(c, u, "editar", d.id, {});
      return d.id;
    }
    const id = (
      await c.query<{ id: string }>(
        "INSERT INTO com_conteudos(entidade_id,temporada,titulo,pauta,canal,previsto,responsavel_id,jogo_id,contrapartida_id,criado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
        [
          d.entidade,
          d.temporada,
          d.titulo,
          d.pauta,
          d.canal,
          d.previsto,
          d.responsavel,
          d.jogo,
          d.contrapartida,
          u.id,
        ],
      )
    ).rows[0].id;
    await log(c, u, "criar", id, {});
    return id;
  });
}
export const StatusForm = z.object({
  id: uuid,
  status: z.enum(
    Object.keys(STATUS_CONTEUDO) as [StatusConteudo, ...StatusConteudo[]],
  ),
  observacao: z.string().trim().max(1500),
  evidencia: z.string().trim().max(500),
  publicado: z.union([ts, z.literal("")]).transform((x) => x || null),
  entregar: z.boolean(),
});
export async function moverConteudo(u: Usuario, d: z.infer<typeof StatusForm>) {
  exigir(u);
  return transaction(async (c) => {
    const r = await travar(c, u, d.id);
    if (!PROXIMOS[r.status].includes(d.status))
      throw new ErroComunicacao("Transição inválida. Atualize a página.");
    if (
      d.status === "publicado" &&
      !(
        await c.query(
          "SELECT 1 FROM com_conteudos WHERE id=$1 AND responsavel_id=$2 AND aprovado_por IS NOT NULL AND versao_aprovada=versao",
          [d.id, u.id],
        )
      ).rowCount
    )
      throw new ErroComunicacao(
        "Somente o responsável pode confirmar a versão aprovada.",
      );
    if (d.status === "aprovado" && !aprovaComunicacao(u.perfil))
      throw new ErroComunicacao("Sem permissão para aprovar.");
    if (
      (d.status === "cancelado" ||
        (r.status === "revisao" && d.status === "producao")) &&
      d.observacao.length < 5
    )
      throw new ErroComunicacao("Informe o motivo.");
    if (d.status === "publicado" && (!d.publicado || d.evidencia.length < 3))
      throw new ErroComunicacao(
        "Registre data, horário e evidência da publicação.",
      );
    if (
      d.status === "publicado" &&
      d.publicado! >
        new Intl.DateTimeFormat("sv-SE", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        })
          .format(new Date())
          .replace(" ", "T")
    )
      throw new ErroComunicacao("Publicação não pode ser futura.");
    await c.query(
      `UPDATE com_conteudos SET status=$2,observacao=$3,publicado_em=CASE WHEN $2='publicado' THEN $4::timestamp ELSE NULL END,evidencia=CASE WHEN $2='publicado' THEN $5 ELSE NULL END,aprovado_por=CASE WHEN $2='aprovado' THEN $6::uuid WHEN $2='producao' THEN NULL ELSE aprovado_por END,aprovado_em=CASE WHEN $2='aprovado' THEN now() WHEN $2='producao' THEN NULL ELSE aprovado_em END,atualizado_em=now() WHERE id=$1`,
      [
        d.id,
        d.status,
        d.observacao || null,
        d.publicado,
        d.evidencia || null,
        u.id,
      ],
    );
    // A publicação comprova a entrega, mas não encerra uma obrigação com múltiplas peças sem confirmação humana.
    if (d.status === "publicado" && d.entregar) {
      if (!r.contrapartida_id)
        throw new ErroComunicacao("Conteúdo sem contrapartida vinculada.");
      const cp = (
        await c.query<{ id: string; oportunidade_id: string }>(
          "SELECT p.id,p.oportunidade_id FROM com_contrapartidas p JOIN com_oportunidades o ON o.id=p.oportunidade_id JOIN jur_contratos k ON k.id=o.contrato_id WHERE p.id=$1 AND o.entidade_id=$2 AND o.temporada=$3 AND k.entidade_id=o.entidade_id AND k.status IN ('assinado','vigente') AND p.status IN ('prevista','em_execucao') FOR UPDATE OF p,o",
          [r.contrapartida_id, r.entidade_id, r.temporada],
        )
      ).rows[0];
      if (!cp)
        throw new ErroComunicacao(
          "Contrapartida já encerrada ou contrato indisponível. Desmarque a conclusão para registrar apenas a publicação.",
        );
      await c.query(
        "UPDATE com_contrapartidas SET status='entregue',entregue_em=$2::timestamp::date,evidencia=$3 WHERE id=$1",
        [cp.id, d.publicado, d.evidencia],
      );
      await c.query(
        "INSERT INTO com_historico(oportunidade_id,acao,alteracoes,usuario_id) VALUES($1,'contrapartida_status',$2,$3)",
        [
          cp.oportunidade_id,
          JSON.stringify({
            contrapartida_id: cp.id,
            status: "entregue",
            conteudo: d.id,
          }),
          u.id,
        ],
      );
    }
    await log(c, u, "status", d.id, {
      de: r.status,
      para: d.status,
      observacao: d.observacao,
      entrega: d.entregar && d.status === "publicado",
    });
  });
}
export async function anexarConteudo(u: Usuario, id: string, arquivo: unknown) {
  exigir(u);
  uuid.parse(id);
  const a = await arquivoSeguro(arquivo);
  if (!a) throw new ErroComunicacao("Selecione um arquivo.");
  return transaction(async (c) => {
    const r = await travar(c, u, id);
    if (!["pauta", "producao"].includes(r.status))
      throw new ErroComunicacao(
        "Retorne o conteúdo à produção antes de mudar os anexos.",
      );
    await c.query(
      "INSERT INTO com_conteudo_anexos(conteudo_id,nome,mime,arquivo,criado_por) VALUES($1,$2,$3,$4,$5)",
      [id, a.nome, a.mime, a.bytes, u.id],
    );
    await log(c, u, "anexo", id, { nome: a.nome });
  });
}
export async function arquivoConteudo(u: Usuario, id: string) {
  exigir(u);
  if (!uuid.safeParse(id).success) return null;
  return one<{ arquivo: Buffer; nome: string; mime: string }>(
    `SELECT a.arquivo,a.nome,a.mime FROM com_conteudo_anexos a JOIN com_conteudos c ON c.id=a.conteudo_id WHERE a.id=$1 AND c.entidade_id=ANY($2::uuid[]) AND ${escopoEditorial}`,
    [id, await idsEntidades(u), u.perfil !== "comercial", u.id],
  );
}
export async function dadosComunicacao(u: Usuario, anoInput?: string) {
  exigir(u);
  const [ents, temporadas, atual] = await Promise.all([
    idsEntidades(u),
    listarTemporadas(),
    temporadaAtual(),
  ]);
  const t =
    temporadas.find((t) => String(t.ano) === anoInput) ??
    temporadas.find((t) => t.ano === atual);
  const ano = t?.ano ?? atual;
  const [entidades, responsaveis, jogos, contrapartidas, conteudos] =
    await Promise.all([
      entidadesDoUsuario(u),
      query<{ id: string; nome: string }>(
        "SELECT DISTINCT u.id,u.nome FROM usuarios u LEFT JOIN usuario_entidades ue ON ue.usuario_id=u.id WHERE u.ativo AND u.perfil IN ('admin','presidencia','comercial') AND (u.perfil='admin' OR ue.entidade_id=ANY($1::uuid[])) ORDER BY nome",
        [ents],
      ),
      query<{ id: string; nome: string }>(
        "SELECT j.id,to_char(j.data,'DD/MM/YYYY')||' · CRAC x '||j.adversario nome FROM fut_jogos j JOIN fut_equipes e ON e.id=j.equipe_id WHERE e.codigo='PRO' AND e.entidade_id=ANY($1::uuid[]) AND j.data BETWEEN $2::date AND $3::date ORDER BY j.data",
        [ents, t?.inicio ?? ano - 1 + "-11-01", t?.fim ?? ano + "-10-31"],
      ),
      query<{ id: string; nome: string }>(
        "SELECT p.id,pa.nome||' · '||p.descricao nome FROM com_contrapartidas p JOIN com_oportunidades o ON o.id=p.oportunidade_id JOIN parceiros pa ON pa.id=o.parceiro_id JOIN jur_contratos k ON k.id=o.contrato_id WHERE o.entidade_id=ANY($1::uuid[]) AND o.temporada=$2 AND k.entidade_id=o.entidade_id AND k.status IN ('assinado','vigente') AND p.status<>'cancelada' ORDER BY nome",
        [ents, ano],
      ),
      query<{
        id: string;
        entidade_id: string;
        titulo: string;
        pauta: string;
        canal: keyof typeof CANAIS;
        previsto: string;
        status: StatusConteudo;
        responsavel_id: string | null;
        responsavel: string | null;
        jogo_id: string | null;
        jogo: string | null;
        contrapartida_id: string | null;
        contrapartida: string | null;
        publicado_em: string | null;
        evidencia: string | null;
        observacao: string | null;
        aprovador: string | null;
      }>(
        `SELECT c.id,c.entidade_id,c.titulo,c.pauta,c.canal,to_char(c.previsto,'YYYY-MM-DD"T"HH24:MI') previsto,c.status,c.responsavel_id,u.nome responsavel,c.jogo_id,j.adversario jogo,c.contrapartida_id,p.descricao contrapartida,to_char(c.publicado_em,'YYYY-MM-DD"T"HH24:MI') publicado_em,c.evidencia,c.observacao,ap.nome aprovador FROM com_conteudos c LEFT JOIN usuarios u ON u.id=c.responsavel_id LEFT JOIN usuarios ap ON ap.id=c.aprovado_por LEFT JOIN fut_jogos j ON j.id=c.jogo_id LEFT JOIN com_contrapartidas p ON p.id=c.contrapartida_id WHERE c.entidade_id=ANY($1::uuid[]) AND c.temporada=$2 AND ${escopoEditorial} ORDER BY c.previsto LIMIT 1500`,
        [ents, ano, u.perfil !== "comercial", u.id],
      ),
    ]);
  const anexos = await query<{ id: string; conteudo_id: string; nome: string }>(
    "SELECT id,conteudo_id,nome FROM com_conteudo_anexos WHERE conteudo_id=ANY($1::uuid[]) ORDER BY criado_em",
    [conteudos.map((c) => c.id)],
  );
  return {
    ano,
    temporadas,
    entidades,
    responsaveis,
    jogos,
    contrapartidas,
    conteudos,
    anexos,
  };
}
export async function resumoComunicacao(u: Usuario, ano: number) {
  exigir(u);
  const ents = await idsEntidades(u);
  return query<{ status: StatusConteudo; n: number }>(
    `SELECT status,COUNT(*)::int n FROM com_conteudos c WHERE entidade_id=ANY($1::uuid[]) AND temporada=$2 AND ${escopoEditorial} GROUP BY status`,
    [ents, ano, u.perfil !== "comercial", u.id],
  );
}
