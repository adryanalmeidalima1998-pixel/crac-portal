import "server-only";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  arquivo,
  acesso,
  evento,
  exigir,
  hoje,
  reforcar,
  type U,
  type C,
} from "./base";
import { transaction, query } from "../db";
export type Dados = Record<string, string>;
export type Contexto = {
  c: C;
  u: U;
  e: string;
  id: string;
  d: Dados;
  novo: Dados;
  autor: string;
  acao: string;
  estado: string;
  versao: number;
};
export type Passo = {
  de: string;
  para: string;
  nome: string;
  perfis: string;
  campos?: string;
  indep?: boolean;
};
export type Modelo = {
  nome: string;
  grupo: number;
  leitura: string;
  texto: string;
  passos: Passo[];
  validar: (x: Contexto) => Promise<void>;
  privado?: boolean;
  rota?: string;
};
export const passo = (
  de: string,
  para: string,
  nome: string,
  perfis: string,
  campos = "",
  indep = false,
): Passo => ({ de, para, nome, perfis, campos, indep });
export const inclui = (lista: string, k: string) =>
  lista.split(",").includes(k);
export const campos = (s = "") =>
  s
    .split("|")
    .filter(Boolean)
    .map((v) => {
      const [n, l, t = "text", op] = v.split(":");
      return { n, l: l || n, t, opcional: op === "?" };
    });
export const opcoes: Record<string, string> = {
  rubrica:
    "SELECT r.id,f.nome||' / '||r.nome||' · '||r.programa||' / '||r.gasto nome FROM fin_rubricas r JOIN fin_fontes f ON f.id=r.fonte_id WHERE f.entidade_id=$1 AND f.status='ativa'",
  fonte: "SELECT id,nome FROM fin_fontes WHERE entidade_id=$1",
  centro:
    "SELECT id,nome FROM centros_custo WHERE ativo AND (entidade_id=$1 OR entidade_id IS NULL)",
  usuario:
    "SELECT u.id,u.nome FROM usuarios u JOIN usuario_entidades e ON e.usuario_id=u.id WHERE u.ativo AND e.entidade_id=$1",
  parceiro:
    "SELECT id,nome FROM parceiros WHERE ativo AND $1::uuid IS NOT NULL",
};
export async function lista(t: string, e: string) {
  return query<{ id: string; nome: string }>(opcoes[t] + " ORDER BY nome", [e]);
}
export async function designado(
  x: Contexto,
  funcao: string,
  valor = 0,
  usuario = x.u.id,
) {
  const r = (
    await x.c.query(
      "SELECT * FROM gov_designacoes WHERE entidade=$1 AND usuario=$2 AND funcao=$3 AND revogada IS NULL AND $4::date BETWEEN inicio AND fim AND teto>=$5 FOR SHARE",
      [x.e, usuario, funcao, hoje(), valor],
    )
  ).rows;
  exigir(
    r.length === 1,
    "Confira designação, vigência e alçada para " + funcao + ".",
  );
  x.d["ato_" + funcao] = r[0].id;
  return r[0];
}
export const sensivel = (m: Modelo, p: Passo) =>
  p.indep ||
  m.grupo === 21 ||
  [
    "preparado",
    "titulado",
    "fechada",
    "desligado",
    "vigente",
    "reservada",
    "validado",
    "homologado",
    "contratada",
    "importado",
    "arquivado",
    "revogado",
  ].includes(p.para);
export async function processar(
  u: U,
  f: FormData,
  modelos: Record<string, Modelo>,
) {
  const val = (n: string) => String(f.get(n) ?? "").trim();
  const tipo = val("tipo"),
    m = modelos[tipo],
    e = z.uuid().parse(val("entidade")),
    a = val("passo");
  const p = m?.passos?.find((s) => s.nome === a);
  exigir(p, "Etapa indisponível.");
  await acesso(u, e, p.perfis.split(","));
  if (process.env.NODE_ENV !== "test" && sensivel(m, p))
    await reforcar(u, String(f.get("senha") ?? ""), val("otp"));
  const id = p.de ? z.uuid().parse(val("id")) : randomUUID();
  return transaction(async (c) => {
    const r = p.de
      ? (
          await c.query(
            "SELECT * FROM gov_processos WHERE id=$1 AND entidade=$2 AND tipo=$3 FOR UPDATE",
            [id, e, tipo],
          )
        ).rows[0]
      : null;
    exigir(
      !p.de ||
        (r && inclui(p.de, r.estado) && r.versao === Number(val("versao"))),
      "Estado alterado. Recarregue antes de decidir.",
    );
    exigir(!p.indep || u.id !== r?.autor, "Exige responsável independente.");
    exigir(
      !r || inclui(m.leitura, u.perfil) || u.id === r.autor,
      "Registro fora do seu acesso.",
    );
    const novo: Dados = {},
      d: Dados = { ...r?.dados },
      versao = (r?.versao || 0) + 1;
    for (const { n, l, t, opcional } of campos(p.campos)) {
      let v = val(n);
      if (t === "csv") {
        const file = f.get(n);
        exigir(
          file instanceof File &&
            file.size <= 128000 &&
            file.name.endsWith(".csv"),
          "Use CSV de até 128 kB.",
        );
        v = await file.text();
        d[n] = novo[n] = v;
        continue;
      }
      if (t === "file") {
        const file = f.get(n) as File;
        if (opcional && !file?.size) continue;
        v = await arquivo(
          c,
          u,
          e,
          m.leitura,
          tipo === "reembolso" && n === "nota" ? "despesa" : tipo + "." + n,
          file,
        );
      } else {
        if (!v && opcional) continue;
        exigir(v && v.length <= 4000, "Confira " + l + ".");
        if (t === "date") z.iso.date().parse(v);
        if (t === "datetime-local") z.iso.datetime({ local: true }).parse(v);
        if (t === "number")
          exigir(/^\d{1,9}(\.\d{1,2})?$/.test(v), "Número inválido em " + l);
        if (t.startsWith("=")) exigir(inclui(t.slice(1), v), "Opção inválida.");
        if (Object.hasOwn(opcoes, t))
          exigir(
            (
              await c.query(
                "SELECT 1 FROM (" + opcoes[t] + ") op WHERE op.id=$2",
                [
                  e,
                  t === "atleta"
                    ? z.string().regex(/^\d+$/).parse(v)
                    : z.uuid().parse(v),
                ],
              )
            ).rowCount,
            "Confira " + l + " e a entidade.",
          );
      }
      d[n] = novo[n] = v;
    }
    if (!r)
      await c.query(
        "INSERT INTO gov_processos(id,entidade,autor,tipo,dados,estado) VALUES($1,$2,$3,$4,$5,$6)",
        [id, e, u.id, tipo, d, p.para],
      );
    await m.validar({
      c,
      u,
      e,
      id,
      d,
      novo,
      estado: r?.estado || "",
      autor: r?.autor || u.id,
      versao,
      acao: p.para,
    });
    await c.query(
      "UPDATE gov_processos SET estado=$2,versao=$3,dados=$4,atualizado=now(),guardar_ate=greatest(guardar_ate,current_date+interval '5 years') WHERE id=$1",
      [id, p.para, versao, d],
    );
    await evento(c, u, e, tipo, id, a, { estado: p.para, versao, d });
    return "Protocolo " + id.slice(0, 8) + " · " + p.para;
  });
}
