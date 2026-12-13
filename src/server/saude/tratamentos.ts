import "server-only";
import type { Usuario } from "../auth";
import { query } from "../db";
import { idsEntidades } from "../entidades";
import { minhasEquipes } from "../futebol/elenco";
import { ErroSaude, podeSaude } from "./disponibilidade";

type Equipe = { id: string; nome: string };
type Atleta = { id: number; nome: string; equipe_id: string; equipe: string; foto_id: number | null };
type Acompanhamento = {
  id: number;
  atleta_id: number;
  status: string | null;
  disponibilidade: string | null;
  estagio: string | null;
  conduta: string | null;
  data_entrada: string | null;
  previsao_retorno: string | null;
};
type Atendimento = {
  id: number;
  atleta_id: number;
  data: string | null;
  periodo: string | null;
  tipo_trabalho: string | null;
  pre_pos: string | null;
};

const POR_PAGINA = 50;

/** Consulta operacional. Seleciona apenas os campos de tratamento nesta visão. */
export async function consultarTratamentos(u: Usuario, f: { equipe?: string; atleta?: number; de: string; ate: string; pagina: number; temporada?: number }) {
  if (!podeSaude(u, "tratamentos")) throw new ErroSaude("Seu perfil não consulta os tratamentos.");
  const equipes: Equipe[] = u.perfil === "comissao"
    ? await minhasEquipes(u)
    : await query<Equipe>("SELECT id, nome FROM fut_equipes WHERE ativa AND entidade_id = ANY($1::uuid[]) ORDER BY ordem, nome", [await idsEntidades(u)]);
  if (f.equipe && !equipes.some((e) => e.id === f.equipe)) return null;

  const todosAtletas = await query<Atleta>(
    `SELECT s.id, s.nome, s.foto_id, e.id equipe_id, e.nome equipe
     FROM fut_vinculos v JOIN squad s ON s.id = v.atleta_id JOIN fut_equipes e ON e.id = v.equipe_id
     WHERE v.fim IS NULL AND COALESCE(s.ativo, true) AND v.equipe_id = ANY($1::uuid[])
     ORDER BY s.nome, s.id`,
    [equipes.map((e) => e.id)],
  );
  if (f.atleta != null && !todosAtletas.some((a) => a.id === f.atleta)) return null;
  const atletas = f.equipe ? todosAtletas.filter((a) => a.equipe_id === f.equipe) : todosAtletas;
  const atleta = atletas.find((a) => a.id === f.atleta)?.id;
  const ids = atleta == null ? atletas.map((a) => a.id) : [atleta];
  if (!ids.length) return { equipes, atletas, atleta, acompanhamentos: [], atendimentos: [], historico: [], resumoAtendimentos: [], temProxima: false };

  const [acompanhamentos, atendimentos,historico,resumoAtendimentos] = await Promise.all([
    query<Acompanhamento>(
      `SELECT c.id, c.atleta_id, c.status, c.disponibilidade, c.estagio, c.conduta,
              c.data_entrada::text, c.previsao_retorno::text
       FROM dm_cases c JOIN squad s ON s.id = c.atleta_id
       WHERE c.atleta_id = ANY($1::int[])
       ORDER BY s.nome, c.data_entrada DESC NULLS LAST, c.id DESC`,
      [ids],
    ),
    query<Atendimento>(
      `SELECT l.id, l.atleta_id, l.data::text, l.periodo, l.tipo_trabalho, l.pre_pos
       FROM dm_logs l
       WHERE l.atleta_id = ANY($1::int[])
         AND COALESCE(l.data, l.criado_em::date) BETWEEN $2::date AND $3::date
       ORDER BY COALESCE(l.data, l.criado_em::date) DESC, l.criado_em DESC, l.id DESC
       LIMIT $4 OFFSET $5`,
      [ids, f.de, f.ate, POR_PAGINA + 1, (f.pagina - 1) * POR_PAGINA],
    ),
    f.temporada?query<{id:number;atleta_id:number;data_entrada:string|null;data_alta:string|null;dias_fora:number|null;estagio_final:string|null;conduta:string|null}>(`SELECT id,atleta_id,COALESCE(data_entrada,data_lesao)::text data_entrada,data_alta::text,dias_fora,estagio_final,conduta FROM dm_historico WHERE atleta_id=ANY($1::int[]) AND temporada=$2 ORDER BY COALESCE(data_alta,data_entrada,data_lesao) DESC NULLS LAST,id DESC`,[ids,String(f.temporada)]):Promise.resolve([]),
    query<{tipo:string;n:number}>(`SELECT COALESCE(tipo_trabalho,'Não classificado') tipo,count(*)::int n FROM dm_logs WHERE atleta_id=ANY($1::int[]) AND COALESCE(data,criado_em::date) BETWEEN $2::date AND $3::date GROUP BY 1 ORDER BY n DESC,1`,[ids,f.de,f.ate]),
  ]);

  return { equipes, atletas, atleta, acompanhamentos,historico,resumoAtendimentos, atendimentos: atendimentos.slice(0, POR_PAGINA), temProxima: atendimentos.length > POR_PAGINA };
}
