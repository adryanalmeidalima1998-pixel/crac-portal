import { z } from "zod";
export const lote = z
  .array(
    z
      .object({
        nome: z.string().trim().min(2).max(120),
        email: z.email().toLowerCase().max(200).endsWith("@cracoficial.com.br"),
        perfil: z.enum([
          "vice",
          "tesouraria",
          "pagamentos",
          "auxiliar",
          "supervisor",
          "saude",
          "fisioterapia",
          "fisiologia",
          "comissao",
          "nutricao",
          "comercial",
        ]),
      })
      .strict(),
  )
  .min(1)
  .max(30)
  .refine((rows) => new Set(rows.map((x) => x.email)).size === rows.length);
