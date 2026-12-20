import "server-only";
import { query, transaction } from "./db";
import type { Usuario } from "./auth";
import { previsao, type Revisao } from "@/lib/previsao";
import { hojeBR } from "@/lib/periodo";
import { z } from "zod";
export const acessaPlano = (u: Usuario) =>
  !u.trocar_senha && ["admin", "presidencia", "financeiro"].includes(u.perfil);
const condicao = `p.competicao='Goiano' AND p.temporada=2027 AND e.nome_curto='CRAC' AND e.ativa
AND EXISTS(SELECT FROM usuarios q WHERE q.id=$1 AND q.ativo AND NOT q.trocar_senha AND q.perfil=$2 AND
(q.perfil='admin' OR EXISTS(SELECT FROM usuario_entidades ue WHERE ue.entidade_id=e.id AND ue.usuario_id=q.id)))`;
export async function revisoes(u: Usuario, limite = 25) {
  if (!acessaPlano(u)) return [];
  const [schema] = await query("SELECT to_regclass('fut_previsoes') IS NOT NULL AS pronto");
  if (!schema?.pronto) return [];
  return query<Revisao>(
    `SELECT p.entidade,p.versao,p.dados,p.motivo,coalesce(a.nome,'Presidência') autor,
 to_char(p.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') data
 FROM fut_previsoes p JOIN entidades e ON p.entidade=e.id LEFT JOIN usuarios a ON a.id=p.autor
 WHERE ${condicao} ORDER BY p.versao DESC LIMIT $3`,
    [u.id, u.perfil, limite],
  );
}
export async function salvarPlano(u: Usuario, entrada: unknown) {
  if (!acessaPlano(u)) return "Sem permissão.";
  const r = z
    .object({
      versao: z.number().int().positive(),
      motivo: z.string().trim().min(4).max(300),
      dados: previsao,
    })
    .safeParse(entrada);
  if (!r.success) return r.error.issues[0].message;
  const { versao, motivo, dados } = r.data;
  if (dados.folha > hojeBR().iso)
    return "A versão da folha não pode ser futura.";
  return transaction(async (c) => {
    const atual = (
      await c.query<Revisao>(
        `SELECT p.* FROM fut_previsoes p JOIN entidades e ON p.entidade=e.id WHERE ${condicao} ORDER BY versao DESC LIMIT 1 FOR UPDATE OF p`,
        [u.id, u.perfil],
      )
    ).rows[0];
    if (!atual) return "Entidade não autorizada.";
    const conflito =
      "Já existe uma revisão mais recente. Recarregue antes de editar.";
    if (atual.versao !== versao) return conflito;
    if (
      u.perfil === "financeiro" &&
      (["referencia", "escopo", "alerta"] as const).some(
        (k) => dados[k] !== atual.dados[k],
      )
    )
      return "Apenas a Presidência ou a administração redefine os limites da simulação.";
    const nova = await c.query(
      `INSERT INTO fut_previsoes(entidade,temporada,competicao,versao,dados,motivo,autor)
 VALUES($1,2027,'Goiano',$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [atual.entidade, versao + 1, dados, motivo, u.id],
    );
    return nova.rowCount ? null : conflito;
  });
}

// A referência comunicada em 18/12 consta da migração 058. Não grava nem substitui versões.
export async function referenciaGoiano(u: Usuario): Promise<Revisao | null> {
  if (!acessaPlano(u)) return null;
  const [r] = await revisoes(u,1);
  if(r) return r;
  const [e] = await query<{id:string}>(`SELECT e.id FROM entidades e
    JOIN usuarios q ON q.id=$1 AND q.ativo AND NOT q.trocar_senha AND q.perfil=$2
    WHERE e.ativa AND e.nome_curto='CRAC' AND
    (q.perfil='admin' OR EXISTS(SELECT FROM usuario_entidades ue WHERE ue.entidade_id=e.id AND ue.usuario_id=q.id))`, [u.id,u.perfil]);
  if(!e)return null;
  return {entidade:e.id,versao:0,autor:"Presidência",data:"18/12/2026",motivo:"Referência inicial do Goiano",
    dados:{referencia:150000000,escopo:"pendente",criterio:"",folha:"",meses:[],conferido:false,alerta:null}};
}
