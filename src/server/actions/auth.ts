"use server";
import { redirect } from "next/navigation";
import { hashPassword, verifyPassword } from "@/lib/password";
import { entrar, registrar, sair, usuarioAtual } from "../auth";
import { one, query } from "../db";

export type Estado = { erro?: string; ok?: string } | null;

export async function loginAction(_: Estado, form: FormData): Promise<Estado> {
  const email = String(form.get("email") ?? "");
  const senha = String(form.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe e-mail e senha." };
  if (!(await entrar(email, senha))) return { erro: "E-mail ou senha incorretos." };
  redirect("/");
}

export async function sairAction() {
  await sair();
  redirect("/login");
}

export async function trocarSenhaAction(_: Estado, form: FormData): Promise<Estado> {
  const u = await usuarioAtual();
  if (!u) redirect("/login");
  const atual = String(form.get("atual") ?? "");
  const nova = String(form.get("nova") ?? "");
  const conf = String(form.get("confirmacao") ?? "");
  if (nova.length < 8) return { erro: "A nova senha precisa ter pelo menos 8 caracteres." };
  if (nova !== conf) return { erro: "A confirmação não confere." };
  const row = await one<{ senha_hash: string }>("SELECT senha_hash FROM usuarios WHERE id = $1", [u.id]);
  if (!row || !(await verifyPassword(atual, row.senha_hash))) return { erro: "Senha atual incorreta." };
  await query("UPDATE usuarios SET senha_hash = $1, trocar_senha = false WHERE id = $2", [await hashPassword(nova), u.id]);
  await registrar(u.id, "senha.trocada", u.id);
  redirect("/");
}
