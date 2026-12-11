import { beforeAll, afterAll, it, expect, describe } from "vitest";
import { randomUUID } from "node:crypto";
import { query, encerrarPool } from "@/server/db";
import { ficha, atualizarPerfil } from "@/server/perfil-atleta";
import { indicadores } from "@/lib/atletas/indicadores";
import type { Usuario } from "@/server/auth";
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
it("preserva ausência de base em custos e distingue banco de entrada", () => {
  const banco = { situacao: "Banco", minutos: 0, gols: 0, assistencias: 0 };
  expect(indicadores([banco], 5000)).toMatchObject({
    disputados: 0,
    custoMinuto: null,
    custoJogo: null,
    utilizacao: 0,
  });
  expect(
    indicadores(
      [
        { ...banco, situacao: null },
        { ...banco, situacao: "Entrou", minutos: 20 },
      ],
      5000,
    ).custoJogo,
  ).toBeNull();
});
describe.skipIf(!url)("perfil integrado do atleta", () => {
  let admin: Usuario,
    dm: Usuario,
    pres: Usuario,
    com: Usuario,
    jogo: string,
    id: number,
    linha: string,
    eq: string;
  const mes = "2058-03";
  beforeAll(async () => {
    if (!["127.0.0.1", "localhost"].includes(new URL(url!).hostname))
      throw Error("Use um banco de testes local.");
    const usuario = async (perfil: string) =>
      (
        await query(
          "INSERT INTO usuarios(email,nome,senha_hash,perfil) VALUES($1,$2,'teste',$2) RETURNING *",
          [randomUUID() + "@teste.local", perfil],
        )
      )[0] as Usuario;
    admin = await usuario("admin");
    dm = await usuario("saude");
    pres = await usuario("presidencia");
    com = await usuario("comissao");
    const equipe = (
      await query("SELECT id,entidade_id FROM fut_equipes WHERE codigo='PRO'")
    )[0];
    eq = equipe.id;
    for (const u of [dm, pres, com])
      await query("INSERT INTO usuario_entidades VALUES($1,$2)", [
        u.id,
        equipe.entidade_id,
      ]);
    id = (
      await query(
        "INSERT INTO squad(nome) VALUES('Atleta teste integrado') RETURNING id",
      )
    )[0].id;
    await query(
      "INSERT INTO fut_vinculos(atleta_id,equipe_id,temporada,inicio,motivo) VALUES($1,$2,2058,'2058-03-01','cadastro')",
      [id, eq],
    );
    jogo = (
      await query(
        "INSERT INTO fut_jogos(equipe_id,data,adversario,status,chave_envio) VALUES($1,'2058-03-12','Visitante','realizado',$2) RETURNING id",
        [eq, randomUUID()],
      )
    )[0].id;
    const folha = (
      await query(
        "INSERT INTO folha_meses(competencia) VALUES('2058-03-01') RETURNING id",
      )
    )[0].id;
    linha = (
      await query(
        "INSERT INTO folha_itens(mes_id,nome,grupo,linha,ordem,remuneracao,componentes) VALUES($1,'Atleta teste integrado','Elenco',1,1,4500,$2) RETURNING id",
        [folha, JSON.stringify({ moradia: 400 })],
      )
    )[0].id;
    await query(
      "INSERT INTO dm_cases(jogador,atleta_id,diagnostico,data_entrada) VALUES('Atleta teste integrado',$1,'Clínico de teste','2058-03-03')",
      [id],
    );
  });
  afterAll(encerrarPool);
  it("calcula com a mesma competência e filtra gráficos e detalhes por perfil", async () => {
    const campo = (r: Awaited<ReturnType<typeof ficha>>, k: string) =>
      r?.secoes.flatMap((s) => s.campos).find(([x]) => x === k)?.[1];
    expect(campo(await ficha(pres, id, mes), "Remuneração da folha")).toBe(
      "Sem base",
    );
    await atualizarPerfil(admin, id, mes, form({ acao: "folha", linha }));
    await atualizarPerfil(
      admin,
      id,
      mes,
      form({
        acao: "jogo",
        jogo,
        versao: "0",
        situacao: "Titular",
        minutos: "90",
        gols: "1",
        assistencias: "1",
      }),
    );
    const presidencia = await ficha(pres, id, mes),
      clinico = await ficha(dm, id, mes);
    expect(campo(presidencia, "Remuneração por minuto")).toMatch(/50,00/);
    expect(campo(presidencia, "Remuneração por jogo disputado")).toMatch(
      /4.500,00/,
    );
    expect(JSON.stringify(presidencia)).not.toContain("Clínico de teste");
    expect(JSON.stringify(clinico)).toContain("Clínico de teste");
    expect(clinico?.graficos.some((g) => g.unidade === "R$")).toBe(false);
    expect(campo(clinico, "Remuneração da folha")).toBeUndefined();
    expect(await ficha(com, id, mes)).toBeNull();
    await query(
      "INSERT INTO fut_comissao(usuario_id,equipe_id,funcao) VALUES($1,$2,'treinador')",
      [com.id, eq],
    );
    expect(campo(await ficha(com, id, mes), "Minutos registrados")).toBe("90");
    await expect(
      atualizarPerfil(com, id, mes, form({ acao: "folha", linha })),
    ).rejects.toThrow();
  });
});
