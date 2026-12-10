"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generateTempPassword, hashPassword } from "@/lib/password";
import { exigirEdicao, registrar } from "../auth";
import { query } from "../db";

export type EstadoUsuario = { erro?: string; senha?: string; email?: string } | null;

const Novo = z.object({
  nome: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  perfil: z.enum(["admin", "presidencia", "financeiro", "executivo", "saude", "comissao", "administrativo", "compras", "almoxarifado", "juridico", "comercial", "nutricao", "cozinha", "fisiologia", "rh", "alojamento", "comunicacao"]),
});

export async function criarUsuarioAction(_: EstadoUsuario, form: FormData): Promise<EstadoUsuario> {
  const u = await exigirEdicao("admin");
  const p = Novo.safeParse(Object.fromEntries(form));
  if (!p.success) return { erro: "Confira nome, e-mail e perfil." };
  const senha = generateTempPassword();
  const r = await query("INSERT INTO usuarios (email, nome, senha_hash, perfil) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING RETURNING id", [p.data.email, p.data.nome, await hashPassword(senha), p.data.perfil]);
  if (!r.length) return { erro: "Já existe usuário com esse e-mail." };
  // Todo usuário novo enxerga a entidade principal (CRAC); outras entidades são liberadas em Configurações > Entidades.
  await query("INSERT INTO usuario_entidades (usuario_id, entidade_id) SELECT $1, id FROM entidades WHERE nome_curto = 'CRAC' ON CONFLICT DO NOTHING", [r[0].id]);
  await registrar(u.id, "usuario.criado", String(r[0].id), { email: p.data.email, perfil: p.data.perfil });
  revalidatePath("/usuarios");
  return { senha, email: p.data.email };
}

export async function novaSenhaAction(_: EstadoUsuario, form: FormData): Promise<EstadoUsuario> {
  const u = await exigirEdicao("admin");
  const id = String(form.get("id") ?? "");
  const senha = generateTempPassword();
  const r = await query("UPDATE usuarios SET senha_hash=$1, trocar_senha=true WHERE id=$2 RETURNING email", [await hashPassword(senha), id]);
  if (!r.length) return { erro: "Usuário não encontrado." };
  await query("DELETE FROM sessoes WHERE usuario_id=$1", [id]);
  await registrar(u.id, "usuario.nova_senha", id);
  return { senha, email: String(r[0].email) };
}

export async function ativarAction(form: FormData) {
  const u = await exigirEdicao("admin");
  const id = String(form.get("id") ?? "");
  if (id === u.id) return;
  await query("UPDATE usuarios SET ativo = NOT ativo WHERE id=$1", [id]);
  await query("DELETE FROM sessoes WHERE usuario_id=$1", [id]);
  await registrar(u.id, "usuario.ativo_alterado", id);
  revalidatePath("/usuarios");
}
