import "server-only";
import { query } from "./db";
import { veTodasEntidades } from "@/lib/permissoes";
import type { Usuario } from "./auth";

export type Entidade = { id: string; nome: string; nome_curto: string; tipo: string; cnpj: string | null; ativa: boolean };

/** Entidades que o usuário enxerga: administrador vê todas; os demais, só as vinculadas. */
export async function entidadesDoUsuario(u: Pick<Usuario, "id" | "perfil">, incluirInativas = false): Promise<Entidade[]> {
  if (veTodasEntidades(u.perfil))
    return query<Entidade>(`SELECT id, nome, nome_curto, tipo, cnpj, ativa FROM entidades ${incluirInativas ? "" : "WHERE ativa"} ORDER BY nome_curto`);
  return query<Entidade>(
    `SELECT e.id, e.nome, e.nome_curto, e.tipo, e.cnpj, e.ativa FROM entidades e JOIN usuario_entidades ue ON ue.entidade_id = e.id
     WHERE ue.usuario_id = $1 ${incluirInativas ? "" : "AND e.ativa"} ORDER BY e.nome_curto`,
    [u.id],
  );
}

/** Ids das entidades do usuário (para filtrar consultas no SQL). */
export async function idsEntidades(u: Pick<Usuario, "id" | "perfil">): Promise<string[]> {
  return (await entidadesDoUsuario(u, true)).map((e) => e.id);
}
