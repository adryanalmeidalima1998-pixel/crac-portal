import "server-only";
import { notFound } from "next/navigation";
import { acesso, exigirArea, type Usuario } from "@/server/auth";

/** Identificador fixo do clube nas tabelas do scouting (herdado da base original). */
export const CLUBE_ID = "273d0522-b326-4ba1-97ea-1a8083b57515";

export type Role = "owner" | "admin" | "staff" | "viewer";
export type TenantUserContext = {
  tenant: { id: string; slug: string; displayName: string; ownerDisplayName: string | null; productTitle: string; logoUrl: string | null; modules: string[] };
  session: { user: { id: string; name: string; email: string } };
  role: Role;
  usuario: Usuario;
};

const TENANT = {
  id: CLUBE_ID,
  slug: "crac",
  displayName: "CRAC",
  ownerDisplayName: "CRAC",
  productTitle: "Scouting",
  logoUrl: "/brand/crac-escudo-256.png",
  modules: ["scouting"],
};

function papel(u: Usuario): Role {
  if (u.perfil === "admin" || u.perfil === "presidencia") return "admin";
  return acesso(u, "scouting") === "editar" ? "staff" : "viewer";
}

/**
 * Exige usuário logado com acesso à área de scouting. Quem não tem acesso recebe 404
 * (a área não existe para ele). need "write" exige nível editar; "manage", admin ou presidência.
 */
export async function requireTenantUser(need: "read" | "write" | "manage" = "read"): Promise<TenantUserContext> {
  const u = await exigirArea("scouting");
  const role = papel(u);
  if (need === "write" && role === "viewer") throw new Error("Seu perfil é só de leitura.");
  if (need === "manage" && role !== "admin") throw new Error("Só a administração pode fazer isso.");
  return { tenant: TENANT, session: { user: { id: u.id, name: u.nome, email: u.email } }, role, usuario: u };
}

export async function requireModule(_ctx: TenantUserContext, module: string) {
  if (module !== "scouting") notFound();
}
