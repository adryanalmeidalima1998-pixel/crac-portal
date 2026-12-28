import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { hashPassword, hashToken, newSessionToken, verifyPassword } from "@/lib/password";
import { one, query } from "./db";

import { restritos, type Perfil } from "@/lib/permissoes";
export type { Perfil };
export type Usuario = { id: string; email: string; nome: string; perfil: Perfil; trocar_senha: boolean };

const COOKIE = "crac_sessao";
const DIAS = 7;

export const PERFIS: Record<Perfil, string> = {
  vice: "Vice-presidência",
  tesouraria: "Tesouraria e conselho",
  auxiliar: "Auxiliar de lançamentos",
  supervisor: "Supervisão de operações",
  pagamentos: "Conferência de pagamentos",
  fisioterapia:"Fisioterapia por equipe",
  admin: "Administrador",
  presidencia: "Presidência",
  financeiro: "Financeiro",
  executivo: "Executivo de futebol",
  saude: "Saúde (departamento médico)",
  comissao: "Comissão técnica",
  administrativo: "Administrativo",
  compras: "Compras",
  almoxarifado: "Almoxarifado",
  juridico: "Jurídico",
  comercial: "Comercial e marketing",
  nutricao: "Nutrição",
  cozinha: "Cozinha e refeitório",
  fisiologia: "Fisiologia e preparação física",
};

/**
 * Módulos do portal e quem entra em cada um, como num ERP: o que o perfil não
 * acessa não aparece no menu, e a página ou a API responde como se não existisse.
 */
export type { Area, Nivel } from "@/lib/permissoes";
import { acessoArea, permite, type Acao, type Area, type Nivel } from "@/lib/permissoes";
export const acesso = (u: Pick<Usuario, "perfil">, area: Area): Nivel | null => acessoArea(u.perfil, area);
export const pode = (u: Pick<Usuario, "perfil">, area: Area, nivel: Nivel = "ler") => {
  const a = acesso(u, area);
  return a === "editar" || (a === "ler" && nivel === "ler");
};

/** Quem grava dados financeiros. */
export const podeEditar = (u: Usuario) => pode(u, "financeiro", "editar");
export const veFinanceiro = (u: Usuario) => pode(u, "financeiro");

/** O início usa a mesma rota e renderiza a área de trabalho do perfil autenticado. */
export function inicioDe(_u: Usuario) {
  return "/";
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

/** Operação de Configurações: o administrador ou o responsável autorizado (perfil x ação em cfg.config). */
export async function exigirConfig(acao: Acao): Promise<Usuario> {
  const u = await exigirLogin();
  if (!permite(u.perfil, "cfg.config", acao)) notFound();
  return u;
}
export const podeConfig = (u: Pick<Usuario, "perfil">, acao: Acao) => permite(u.perfil, "cfg.config", acao);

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

export async function trocarSenha(u: Usuario, atual: string, nova: string): Promise<boolean> {
  const row = await one<{ senha_hash: string }>("SELECT senha_hash FROM usuarios WHERE id = $1 AND ativo", [u.id]);
  if (!row || !(await verifyPassword(atual, row.senha_hash))) return false;
  const alterada = await one(
    `WITH alterada AS (
       UPDATE usuarios SET senha_hash = $1, trocar_senha = false
       WHERE id = $2 AND senha_hash = $3 AND ativo RETURNING id
     )
     INSERT INTO auditoria (usuario_id, acao, alvo)
     SELECT id, 'senha.trocada', id::text FROM alterada RETURNING usuario_id`,
    [await hashPassword(nova), u.id, row.senha_hash],
  );
  return !!alterada;
}

export const usuarioAtual = cache(async (): Promise<Usuario | null> => {
 const u=await sessaoDoPortal();
 if(u && restritos.includes(u.perfil)) redirect(u.trocar_senha?"/trocar-senha":"/rotina");
 return u;
});
export async function exigirSessaoIndividual(){
 const u=await sessaoDoPortal();
 if(!u)redirect("/login");
 return u;
}
export const sessaoDoPortal = cache(async (): Promise<Usuario | null> => {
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

export async function encerrarOutrasSessoes(){
  const u=await exigirSessaoIndividual();
  const atual=(await cookies()).get(COOKIE)?.value;
  if(!atual || u.trocar_senha) return;
  await query(`WITH removidas AS (
    DELETE FROM sessoes WHERE usuario_id=$1 AND token_hash<>$2
      AND EXISTS(SELECT 1 FROM sessoes WHERE usuario_id=$1 AND token_hash=$2 AND expira_em>now())
    RETURNING usuario_id)
    INSERT INTO auditoria(usuario_id,acao,alvo,detalhes)
    SELECT $1,'usuario.outras_sessoes_encerradas',$1::uuid::text,jsonb_build_object('quantidade',count(*)) FROM removidas`,
    [u.id,hashToken(atual)]);
}
