import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { hashToken, newSessionToken, verifyPassword } from "@/lib/password";
import { one, query } from "./db";

export type Perfil = "admin" | "presidencia" | "financeiro" | "executivo" | "saude" | "comissao" | "administrativo";
export type Usuario = { id: string; email: string; nome: string; perfil: Perfil; trocar_senha: boolean };

const COOKIE = "crac_sessao";
const DIAS = 7;

export const PERFIS: Record<Perfil, string> = {
  admin: "Administrador",
  presidencia: "Presidência",
  financeiro: "Financeiro",
  executivo: "Executivo de futebol",
  saude: "Saúde e performance",
  comissao: "Comissão técnica",
  administrativo: "Administrativo",
};

/**
 * Módulos do portal e quem entra em cada um, como num ERP: o que o perfil não
 * acessa não aparece no menu, e a página ou a API responde como se não existisse.
 */
export type Area = "financeiro" | "dm" | "elenco" | "scouting" | "usuarios";
export type Nivel = "ler" | "editar";
const ACESSO: Record<Perfil, Partial<Record<Area, Nivel>>> = {
  admin: { financeiro: "editar", dm: "editar", elenco: "editar", scouting: "editar", usuarios: "editar" },
  presidencia: { financeiro: "editar", dm: "editar", elenco: "editar", scouting: "editar" },
  financeiro: { financeiro: "editar" },
  executivo: { dm: "ler", elenco: "editar", scouting: "editar" },
  saude: { dm: "editar" },
  comissao: { dm: "ler", elenco: "ler" },
  administrativo: {},
};
export const acesso = (u: Usuario, area: Area): Nivel | null => ACESSO[u.perfil]?.[area] ?? null;
export const pode = (u: Usuario, area: Area, nivel: Nivel = "ler") => {
  const a = acesso(u, area);
  return a === "editar" || (a === "ler" && nivel === "ler");
};

/** Quem grava dados financeiros. */
export const podeEditar = (u: Usuario) => pode(u, "financeiro", "editar");
export const veFinanceiro = (u: Usuario) => pode(u, "financeiro");

/** Primeira página de cada perfil. */
export function inicioDe(u: Usuario) {
  if (pode(u, "financeiro")) return "/";
  if (pode(u, "dm")) return "/dm";
  if (pode(u, "elenco")) return "/elenco";
  return "/inicio";
}

/** Só exige login (layout comum a todas as áreas). */
export async function exigirLogin(): Promise<Usuario> {
  const u = await usuarioAtual();
  if (!u) redirect("/login");
  return u;
}

/** Módulo do portal: sem acesso, a página responde como inexistente. */
export async function exigirArea(area: Area, nivel: Nivel = "ler"): Promise<Usuario> {
  const u = await exigirLogin();
  if (!pode(u, area, nivel)) notFound();
  return u;
}

export async function entrar(email: string, senha: string): Promise<boolean> {
  const u = await one<{ id: string; senha_hash: string }>(
    "SELECT id, senha_hash FROM usuarios WHERE email = $1 AND ativo",
    [email.trim().toLowerCase()],
  );
  // Mesmo sem usuário, roda a verificação para não revelar pelo tempo de resposta quem existe.
  const ok = await verifyPassword(senha, u?.senha_hash ?? "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
  if (!u || !ok) return false;
  const token = newSessionToken();
  await query("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + make_interval(days => $3))", [hashToken(token), u.id, DIAS]);
  await query("DELETE FROM sessoes WHERE usuario_id = $1 AND expira_em < now()", [u.id]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DIAS * 86400,
  });
  await registrar(u.id, "login", null);
  return true;
}

export async function sair() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await query("DELETE FROM sessoes WHERE token_hash = $1", [hashToken(token)]);
  jar.delete(COOKIE);
}

export const usuarioAtual = cache(async (): Promise<Usuario | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  return one<Usuario>(
    `SELECT u.id, u.email, u.nome, u.perfil, u.trocar_senha FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token_hash = $1 AND s.expira_em > now() AND u.ativo`,
    [hashToken(token)],
  );
});

/**
 * Área financeira: exige login e perfil que vê o financeiro (e, se pedido,
 * permissão de edição ou de administrador). Sem acesso, a página "não existe".
 */
export async function exigirUsuario(nivel: "ler" | "editar" | "admin" = "ler"): Promise<Usuario> {
  const u = await usuarioAtual();
  if (!u) redirect("/login");
  if (nivel === "admin") {
    if (!pode(u, "usuarios", "editar")) notFound();
    return u;
  }
  // A página inicial é o painel financeiro: quem não vê o financeiro vai para o próprio início.
  if (!veFinanceiro(u)) notFound();
  if (nivel === "editar" && !podeEditar(u)) notFound();
  return u;
}

/** Igual a exigirUsuario, mas para server actions: erro em vez de redirecionar. */
export async function exigirEdicao(nivel: "editar" | "admin" = "editar"): Promise<Usuario> {
  const u = await usuarioAtual();
  if (!u) throw new Error("Sessão expirada. Entre de novo.");
  if (nivel === "editar" && !podeEditar(u)) throw new Error("Seu perfil é só de consulta.");
  if (nivel === "admin" && !pode(u, "usuarios", "editar")) throw new Error("Só o administrador pode fazer isso.");
  return u;
}

export async function registrar(usuarioId: string | null, acao: string, alvo: string | null, detalhes: object = {}) {
  await query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1, $2, $3, $4)", [usuarioId, acao, alvo, JSON.stringify(detalhes)]);
}
