import "server-only";
import {query} from "../db";
import {idsEntidades} from "../entidades";
import type {Usuario} from "../auth";
import {podeArea} from "@/lib/permissoes";
export async function atletasParaFolha(u:Usuario){
 if(!podeArea(u.perfil,"financeiro","editar"))return [];
 const ids=await idsEntidades(u);
 return query<{id:number;nome:string;posicao:string|null}>(`SELECT DISTINCT s.id,s.nome,s.posicao FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id JOIN fut_equipes e ON e.id=v.equipe_id WHERE e.entidade_id=ANY($1::uuid[]) AND e.tipo='profissional' ORDER BY s.nome,s.id`,[ids]);
}
