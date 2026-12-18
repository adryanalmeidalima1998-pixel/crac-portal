import "server-only";
import type { Usuario } from "../auth";
import { entidadesDoUsuario } from "../entidades";
import { listarItens } from "../estoque";
import { query } from "../db";

/** Opções do formulário de requisição: entidades do usuário, centros ativos e catálogo com saldo disponível por local. */
export async function opcoesRequisicao(u: Usuario) {
  const [entidades, centros, itens] = await Promise.all([
    entidadesDoUsuario(u),
    query<{ id: string; nome: string }>("SELECT id, nome FROM centros_custo WHERE ativo ORDER BY nome"),
    listarItens(),
  ]);
  return {
    entidades: entidades.map((e) => ({ id: e.id, nome: e.nome, curto: e.nome_curto })),
    prazos:await query<{entidade_id:string;fonte_id:string|null;natureza:string;minimo:string;maximo:string;dias:15|20;base:"aceite"|"apresentacao";uteis:boolean;propostas:number}>(
      "SELECT entidade_id,fonte_id,natureza,minimo,maximo,dias,base,uteis,propostas FROM cmp_politicas WHERE entidade_id=ANY($1::uuid[]) AND (now() AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN inicio AND fim ORDER BY criado_em DESC,id",[entidades.map(e=>e.id)]),
    recursos:await query<{id:string;nome:string}>(`SELECT f.id::text||'/'||coalesce(r.id::text,'') id,e.nome_curto||' · '||f.nome||coalesce(' / '||r.nome,'') nome FROM fin_fontes f JOIN entidades e ON e.id=f.entidade_id LEFT JOIN fin_rubricas r ON r.fonte_id=f.id WHERE f.status='ativa' AND f.entidade_id=ANY($1::uuid[]) ORDER BY 2`,[entidades.map(e=>e.id)]),
    centros,
    catalogo: itens.map((i) => ({
      id: i.id, codigo: i.codigo, descricao: i.descricao, unidade: i.unidade, custo_referencia: i.custo_referencia,
      locais: i.locais.map((l) => ({ local_id: l.local_id, local: l.local, disponivel: l.disponivel })),
    })),
  };
}
