import { it, expect, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { apurar, centavos, previsao, type Plano } from "@/lib/previsao";
import { alcadaCobre } from "@/lib/compras/requisicoes";
import { permite, podeArea } from "@/lib/permissoes";
import { revisoes, salvarPlano } from "@/server/previsao";
import { encerrarPool, one, query } from "@/server/db";
import { atendimento, atletasFisio, meusRegistros } from "@/server/saude/fisio";
import { hojeBR } from "@/lib/periodo";
import type { Perfil, Usuario } from "@/server/auth";
if (process.env.TEST_DATABASE_URL)
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
afterAll(encerrarPool);
const db = it.skipIf(!process.env.TEST_DATABASE_URL);
const plano: Plano = {
  referencia: 150000000,
  escopo: "competicao",
  criterio: "Apenas teste",
  folha: "2026-12-01",
  alerta: 90,
  conferido: true,
  meses: [
    {
      periodo: "2027-01",
      atletas: 120000000,
      comissao: 10000000,
      encargos: 5000000,
      negociacoes: 1,
      operacao: 1000000,
    },
  ],
};
it("não confunde previsão com caixa e exige todos os meses informados sem repetição", () => {
  expect(centavos("1.500.000,00")).toBe(150000000);
  expect(centavos("0,01")).toBe(1);
  expect(centavos("1,555")).toBeNaN();
  expect(apurar(plano)).toMatchObject({ margem: 13999999, alerta: true });
  expect(apurar({ ...plano, escopo: "pendente" }).margem).toBeNull();
  expect(apurar({ ...plano, conferido: false }).margem).toBeNull();
  expect(
    previsao.safeParse({ ...plano, meses: [...plano.meses, ...plano.meses] })
      .success,
  ).toBe(false);
  expect(previsao.safeParse({ ...plano, escopo: "folha" }).success).toBe(false);
  expect(
    previsao.safeParse({
      ...plano,
      meses: [{ ...plano.meses[0], comissao: null }],
    }).success,
  ).toBe(false);
});
it("alçada antiga não libera compras ao Executivo nem prontuário à gestão", () => {
  expect(
    alcadaCobre(
      [
        {
          usuario_id: "e",
          perfil: null,
          centro_custo_id: null,
          ativo: true,
          valor_maximo: null,
        },
      ],
      { id: "e", perfil: "executivo" },
      10,
      [],
    ),
  ).toBe(false);
  expect(permite("executivo", "cmp.requisicoes", "solicitar")).toBe(false);
  for (const p of ["presidencia", "executivo", "fisioterapia"] as const)
    expect(podeArea(p, "dm")).toBe(false);
});
async function pessoa(perfil: Perfil, autorizar = true) {
  const u = (await one<Usuario>(
    "INSERT INTO usuarios(nome,email,senha_hash,perfil,trocar_senha) VALUES('Teste',$1,'x',$2,false) RETURNING *",
    [randomUUID() + "@example.org", perfil],
  ))!;
  if (autorizar)
    await query(
      "INSERT INTO usuario_entidades SELECT $1,id FROM entidades WHERE nome_curto='CRAC'",
      [u.id],
    );
  return u;
}
db(
  "Goiano nasce pendente, preserva versão concorrente e isola entidade e função",
  async () => {
    const pre = await pessoa("presidencia"),
      fin = await pessoa("financeiro");
    const [r] = await revisoes(pre);
    expect(r.dados.referencia).toBe(150000000);
    expect(apurar(r.dados).margem).toBeNull();
    expect(await revisoes(await pessoa("executivo"))).toEqual([]);
    expect(await revisoes(await pessoa("presidencia", false))).toEqual([]);
    const entrada = {
      versao: r.versao,
      motivo: "Teste de conferência",
      dados: plano,
    };
    expect(await salvarPlano(fin, entrada)).toContain("Presidência");
    const a = await Promise.all([
      salvarPlano(pre, entrada),
      salvarPlano(pre, entrada),
    ]);
    expect(a.filter((x) => x === null)).toHaveLength(1);
    expect((await revisoes(pre))[0].versao).toBe(r.versao + 1);
    await expect(
      query("DELETE FROM fut_previsoes WHERE versao=$1", [r.versao]),
    ).rejects.toThrow(/versão/);
  },
);
db(
  "atendimento por equipe, repetição do envio e revogação de sessões",
  async () => {
    const a = await pessoa("fisioterapia"),
      b = await pessoa("fisioterapia");
    const q = (await one("SELECT id FROM fut_equipes WHERE codigo='PRO'"))!;
    const s = (await one(
      "INSERT INTO squad(nome,posicao,ativo) VALUES('Teste de fisioterapia','GOL',true) RETURNING id",
    ))!;
    await query(
      "INSERT INTO fut_vinculos(atleta_id,equipe_id,temporada,inicio,motivo) VALUES($1,$2,2027,current_date-1,'cadastro')",
      [s.id, q.id],
    );
    await query("INSERT INTO dm_equipes_autorizadas VALUES($1,$2)", [
      a.id,
      q.id,
    ]);
    const f = new FormData();
    for (const [k, v] of Object.entries({
      pessoa: q.id + "/" + s.id,
      dia: hojeBR().iso,
      periodo: "Manhã",
      tipo: "Massagem",
      protocolo: randomUUID(),
    }))
      f.set(k, v);
    expect((await atletasFisio(a)).some((p) => p.id === s.id)).toBe(true);
    expect(await atendimento(b, f)).toBe(false);
    expect(await atendimento(a, f)).toBe(true);
    expect(await atendimento(a, f)).toBe(false);
    expect(await meusRegistros(a)).toHaveLength(1);
    expect(await meusRegistros(b)).toHaveLength(0);
    await query(
      "INSERT INTO sessoes(token_hash,usuario_id,expira_em) VALUES($1,$2,now()+interval '1 day')",
      [randomUUID(), a.id],
    );
    await query("UPDATE usuarios SET perfil='comissao' WHERE id=$1", [a.id]);
    expect(
      await one("SELECT 1 FROM sessoes WHERE usuario_id=$1", [a.id]),
    ).toBeNull();
    expect(await meusRegistros(a)).toHaveLength(0);
  },
);

import { lerTotais, cabecalho } from "@/lib/previsao";
it("importação mantém os centavos e rejeita meses repetidos ou dados individuais", () => {
  const linha = "2027-02;8.000,01;0;1;2;3";
  expect(lerTotais(cabecalho + "\n" + linha)[0].atletas).toBe(800001);
  for (const csv of [
    linha + "\n" + linha,
    linha + ";nome",
    linha.replace("8.000,01", "=A1"),
    linha.replace("-02", "-14"),
  ]) {
    expect(() => lerTotais(cabecalho + "\n" + csv)).toThrow();
  }
});
import { podeProsseguir } from "@/server/governanca/prestacao";
it("termo com aprovação externa obrigatória não aceita protocolo ou encerramento sem aceite", () => {
  expect(podeProsseguir("protocolado", "sim", undefined)).toBe(false);
  expect(podeProsseguir("protocolado", "não", undefined)).toBe(true);
  expect(podeProsseguir("encerrado", "sim", "rejeitado")).toBe(false);
  expect(podeProsseguir("encerrado", "sim", undefined)).toBe(false);
  expect(podeProsseguir("encerrado", "sim", "aprovado")).toBe(true);
  expect(podeProsseguir("aprovado", "sim", "aprovado")).toBe(true);
});
