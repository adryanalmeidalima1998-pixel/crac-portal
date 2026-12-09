import "server-only";
import { notFound } from "next/navigation";
import { sql, type SQL } from "drizzle-orm";
import { db, withTenant } from "@/scouting/db/client";
import { requireTenantUser, type TenantUserContext } from "@/scouting/context";
import { CIG, type CigConfig } from "./config";

export class CigError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export type CigContext = TenantUserContext & { cig: CigConfig };

/**
 * Exige usuário com acesso ao scouting. Em escrita exige perfil que grava e
 * requisição vinda do próprio portal (proteção contra CSRF).
 */
export async function requireCig(request: Request | null, write = false): Promise<CigContext> {
  let ctx: TenantUserContext;
  try {
    ctx = await requireTenantUser(write ? "write" : "read");
  } catch (e) {
    if (e instanceof Error && e.message.includes("leitura")) throw new CigError(e.message, 403);
    throw e;
  }
  if (write && request) {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host && new URL(origin).host !== host) throw new CigError("Origem não permitida.", 403);
  }
  return { ...ctx, cig: CIG };
}

export async function q<T = Record<string, unknown>>(tenantId: string, query: SQL): Promise<T[]> {
  return withTenant(db(), tenantId, async (tx) => (await tx.execute(query)).rows as T[]);
}

export const noStore = { "Cache-Control": "private, no-store" };

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: noStore });
}

export function fail(error: unknown) {
  if (error instanceof CigError) return json({ error: error.message }, error.status);
  const digest = (error as { digest?: string })?.digest;
  if (typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR"))) {
    return json({ error: "Não encontrado." }, 404);
  }
  console.error("[cig]", error);
  return json({ error: "Não foi possível concluir. Tente de novo." }, 500);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuid(value: unknown): string {
  const s = String(value ?? "");
  if (!UUID.test(s)) throw new CigError("Identificador inválido.");
  return s;
}

export { sql, notFound };
