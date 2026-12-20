import { z } from "zod";
import { restritos, type Perfil } from "./permissoes";
export const abreRotina = (p: string) =>
  restritos.includes(p) || p === "executivo" || p === "presidencia";
export function classes(p: Perfil) {
  if (!abreRotina(p)) return [];
  return [
    "mensagem",
    ...(["supervisor", "executivo"].includes(p) ? ["urgencia"] : []),
    ...(p === "auxiliar" ? ["despesa"] : []),
    ...(["presidencia", "executivo"].includes(p) ? ["tarefa"] : []),
  ];
}
export function despachos(
  perfil: Perfil,
  classe: string,
  proprio: boolean,
  etapas: string[],
) {
  if (proprio) return [];
  if (classe === "despesa" && perfil === "pagamentos" && !etapas.length)
    return ["conferido", "devolvido"];
  if (classe === "urgencia" && perfil === "presidencia" && !etapas.length)
    return ["ciente"];
  if (classe === "mensagem" && perfil === "presidencia" && !etapas.length)
    return ["respondido"];
  if (classe === "tarefa" && perfil === "supervisor" && !etapas.length)
    return ["concluido"];
  return [];
}
export const registro = z
  .object({
    id: z.uuid(),
    entidade: z.uuid(),
    classe: z.enum(["mensagem", "despesa", "urgencia", "tarefa"]),
    assunto: z.string().trim().min(5).max(320),
    referencia: z.string().trim().max(96),
    centavos: z.number().int().positive().max(999999999).nullable(),
    prazo: z.iso.date().nullable(),
  })
  .strict()
  .refine((v) =>
    v.classe === "urgencia" || v.classe === "despesa"
      ? v.referencia.length >= 3 &&
        v.centavos !== null &&
        (v.classe !== "urgencia" || v.centavos <= 15000)
      : v.centavos === null && (v.classe !== "tarefa" || v.prazo !== null),
  );
