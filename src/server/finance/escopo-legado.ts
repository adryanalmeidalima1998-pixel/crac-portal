import "server-only";
import { one } from "../db";
import type { Usuario } from "../auth";
/** O acervo anterior não tem entidade em todas as linhas. Só o administrador ou quem acessa TODAS
 * as entidades operacionais pode abrir relatórios legados globais. Os módulos novos usam escopo por ID.
 * Após ativação de outra entidade, contas/títulos/executivo/fontes continuam disponíveis por escopo. */
export async function podeLegado(u:Usuario){
 if(u.trocar_senha)return false;
 if(u.perfil==="admin")return true;
 const r=await one<{ok:boolean}>("SELECT NOT EXISTS(SELECT 1 FROM entidades e WHERE (e.ativa OR EXISTS(SELECT 1 FROM fin_titulos t WHERE t.entidade_id=e.id) OR EXISTS(SELECT 1 FROM contas c JOIN lancamentos l ON l.conta_id=c.id WHERE c.entidade_id=e.id)) AND NOT EXISTS(SELECT 1 FROM usuario_entidades ue WHERE ue.usuario_id=$1 AND ue.entidade_id=e.id)) ok",[u.id]);
 return r?.ok===true;
}
export async function exigirLegado(u:Usuario){if(!await podeLegado(u))throw new Error("Seu escopo não inclui todos os dados do histórico legado. Use os relatórios por entidade.");}
