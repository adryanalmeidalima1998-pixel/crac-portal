import "server-only";
import type { Usuario } from "@/server/auth";
import { one } from "@/server/db";
import { idsEntidades } from "@/server/entidades";
import { idAtletaValido } from "@/lib/futebol/ficha-atleta";
import { permite, podeArea } from "@/lib/permissoes";
import { minhasEquipes, podeFut } from "./elenco";

/** Identidade para quem já consulta este atleta no próprio setor. A ficha esportiva completa tem seu próprio acesso. */
export async function identidadeAtleta(u: Usuario, id: number) {
  if (!idAtletaValido(id)) return null;
  const p = u.perfil;
  const futebol = podeFut(u, "ver");
  const desempenho = !futebol && permite(p, "sau.saude", "fisiologia");
  const nutricao = !futebol && permite(p, "nut.nutricao", "individual");
  const estoque = !futebol && permite(p, "est.estoque", "ver");
  const parceiros = !futebol && permite(p, "cad.parceiros", "ver");
  const contratos = !futebol && podeArea(p, "juridico") && permite(p, "jur.contratos", "ver_todas");
  const [equipes, entidades] = await Promise.all([
    futebol ? minhasEquipes(u).then(e => e.map(x => x.id)) : [],
    contratos ? idsEntidades(u) : [],
  ]);
  if (!desempenho && !nutricao && !estoque && !parceiros && !equipes.length && !entidades.length) return null;

  return one<{ id: number; nome: string; posicao: string | null; foto_id: number | null }>(
    `SELECT s.id, s.nome, CASE WHEN $2 OR $3 THEN s.posicao END posicao,
            CASE WHEN $4 THEN s.foto_id END foto_id
     FROM squad s WHERE s.id = $1 AND (
       $2 OR $3
       OR ($5 AND (COALESCE(s.ativo, true) OR EXISTS (SELECT 1 FROM est_kit_entregas e WHERE e.atleta_id = s.id)
                    OR EXISTS (SELECT 1 FROM est_movimentos m WHERE m.atleta_id = s.id)))
       OR ($6 AND s.parceiro_id IS NOT NULL)
       OR EXISTS (SELECT 1 FROM fut_vinculos v WHERE v.atleta_id = s.id AND v.equipe_id = ANY($7::uuid[]))
       OR EXISTS (SELECT 1 FROM fut_contratos_atleta f JOIN jur_contratos k ON k.id = f.contrato_id
                  WHERE f.atleta_id = s.id AND k.entidade_id = ANY($8::uuid[]))
     )`, [id, desempenho, nutricao, podeArea(p, "dm"), estoque, parceiros, equipes, entidades]);
}
