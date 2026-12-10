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
    centros,
    catalogo: itens.map((i) => ({
      id: i.id, codigo: i.codigo, descricao: i.descricao, unidade: i.unidade, custo_referencia: i.custo_referencia,
      locais: i.locais.map((l) => ({ local_id: l.local_id, local: l.local, disponivel: l.disponivel })),
    })),
  };
}
