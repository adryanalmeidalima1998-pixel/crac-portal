import "server-only";
import { z } from "zod";
import type { Usuario } from "./auth";
import { permite, type Recurso, type Acao } from "@/lib/permissoes";
import type { PoolClient } from "pg";
export class ErroRotina extends Error {}
export function autorizar(u: Usuario, recurso: Recurso, acao: Acao = "ver") {
  if (!permite(u.perfil, recurso, acao))
    throw new ErroRotina("Perfil sem acesso a esta operação.");
}
export const campo = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const texto = (f: FormData, k: string) =>
  z.string().min(1).max(200).parse(campo(f, k));
export const id = (f: FormData, k: string) => z.uuid().parse(campo(f, k));
export const dia = (f: FormData, k: string) => z.iso.date().parse(campo(f, k));
export const inteiro = (f: FormData, k: string, min = 1, max = 1000000) =>
  z.coerce.number().int().min(min).max(max).parse(campo(f, k));
export async function auditar(
  c: PoolClient,
  u: Usuario,
  acao: string,
  alvo: string,
) {
  await c.query(
    "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,'{}')",
    [u.id, acao, alvo],
  );
}
export function falha(e: unknown) {
  if (e instanceof ErroRotina) return e.message;
  if (
    e instanceof Error &&
    ["ErroFinanceiro", "ErroEstoque", "ErroCompras"].includes(
      e.constructor.name,
    )
  )
    return e.message;
  if (e instanceof z.ZodError)
    return "Confira os campos obrigatórios, datas e valores.";
  if ((e as { code?: string })?.code === "23505")
    return "Este registro já existe.";
  if ((e as { code?: string })?.code === "23514")
    return "Confira o período, a capacidade e os valores informados.";
  throw e;
}
