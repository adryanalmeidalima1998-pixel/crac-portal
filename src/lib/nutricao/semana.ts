import { z } from "zod";
export const dias = [
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
  "Domingo",
];
export const refeicoes = [
  "Café da manhã",
  "Lanche da manhã",
  "Almoço",
  "Lanche da tarde",
  "Jantar",
];
const texto = z.string().trim().min(1).max(500);
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const pdf = z
  .string()
  .min(100)
  .max(3500000)
  .regex(/^JVBERi0[A-Za-z0-9+/]+=*$/);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const decimal = (min: number, max: number) =>
  z
    .number()
    .min(min)
    .max(max)
    .refine((n) => Math.round(n * 10) === n * 10);
const prato = z.strictObject({
  hora,
  itens: z
    .array(z.tuple([texto, texto]))
    .min(1)
    .max(25),
});
const registro = z.strictObject({
  id: z.number().int().positive(),
  nome: texto,
  consulta: z.boolean(),
  anamnese: z.array(z.string().max(900)).length(9).optional(),
  avaliacao: z
    .strictObject({
      peso: decimal(30, 200),
      altura: decimal(120, 230),
      gordura: decimal(2, 50),
      magra: decimal(20, 150),
      muscular: decimal(10, 120),
    })
    .optional(),
  plano: z
    .strictObject({
      objetivo: z.enum([
        "ganho_massa",
        "manutencao",
        "reducao_gordura",
        "recuperacao",
        "outro",
      ]),
      refeicoes: z.array(prato).length(5),
      pdf,
      hash,
      original: hash.optional(),
    })
    .optional(),
});
export const loteSchema = z
  .strictObject({
    temporada: z.number().int().min(2000).max(2100),
    recebido: z.iso.date(),
    semana: z.strictObject({
      horas: z.array(hora).length(5),
      dias: z.array(z.array(texto).length(5)).length(7),
      pdf,
      hash,
      original: hash.optional(),
    }),
    composicao: z.strictObject({ data: z.iso.date(), hash }),
    anamnese: hash,
    fisio: z
      .strictObject({ data: z.iso.date(), pdf, original: hash })
      .optional(),
    atletas: z.array(registro).min(1).max(80),
  })
  .refine(
    (l) =>
      new Set(l.atletas.map((a) => a.id)).size === l.atletas.length &&
      l.composicao.data <= l.recebido &&
      (!l.fisio || l.fisio.data <= l.recebido),
  );
export type Lote = z.infer<typeof loteSchema>;
export type Prato = z.infer<typeof prato>;
export type Semana = Omit<Lote["semana"], "pdf" | "hash"> & {
  recebido: string;
  temporada: number;
};
export const limite = 3_850_000;
