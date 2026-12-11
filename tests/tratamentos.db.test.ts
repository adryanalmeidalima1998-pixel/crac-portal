import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Usuario } from "@/server/auth";
import { permite, podeArea } from "@/lib/permissoes";
import { inicioPorPerfil } from "@/lib/inicio";

const url = process.env.TEST_DATABASE_URL;

it("abre a consulta de tratamentos na home da comissão sem liberar o módulo clínico", () => {
  expect(permite("comissao", "sau.saude", "tratamentos")).toBe(true);
  expect(podeArea("comissao", "dm")).toBe(false);
  expect(inicioPorPerfil("comissao", true).atalhos.some((t) => t.href === "/saude/tratamentos")).toBe(true);
  expect(permite("financeiro", "sau.saude", "tratamentos")).toBe(false);
});

describe.skipIf(!url)("Consulta de tratamentos do DM", () => {
  let db: typeof import("@/server/db");
  let consultar: typeof import("@/server/saude/tratamentos")["consultarTratamentos"];
  let tecnico: Usuario;
  let semEquipe: Usuario;
  let pro: string;
  let base: string;
  let atletaPro: number;
  let atletaBase: number;
  const tag = randomUUID().slice(0, 8);
  const f = { de: "2027-01-01", ate: "2027-01-31", pagina: 1 };
  const conduta = "Recuperação funcional " + tag;
  const diagnostico = "Diagnóstico clínico " + tag;
  const anotacao = "Anotação reservada " + tag;
  const fora = "Outro elenco " + tag;

  beforeAll(async () => {
    if (!["localhost", "127.0.0.1"].includes(new URL(url!).hostname)) throw new Error("Use um banco local descartável.");
    process.env.DATABASE_URL = url;
    db = await import("@/server/db");
    consultar = (await import("@/server/saude/tratamentos")).consultarTratamentos;
    const equipes = await db.query<{ id: string; codigo: string; entidade_id: string }>(
      "SELECT id, codigo, entidade_id FROM fut_equipes WHERE codigo IN ('PRO','SUB20')",
    );
    pro = equipes.find((e) => e.codigo === "PRO")!.id;
    base = equipes.find((e) => e.codigo === "SUB20")!.id;
    const entidade = equipes.find((e) => e.codigo === "PRO")!.entidade_id;
    const usuario = async (nome: string) => {
      const u = (await db.one<Usuario>(
        "INSERT INTO usuarios(email,nome,perfil,senha_hash) VALUES($1,$2,'comissao','teste') RETURNING id,email,nome,perfil,trocar_senha",
        [nome.toLowerCase() + tag + "@teste.local", nome + tag],
      ))!;
      await db.query("INSERT INTO usuario_entidades (usuario_id, entidade_id) VALUES($1,$2)", [u.id, entidade]);
      return u;
    };
    tecnico = await usuario("Tecnico");
    semEquipe = await usuario("SemEquipe");
    await db.query("INSERT INTO fut_comissao (usuario_id,equipe_id,funcao) VALUES ($1,$2,'treinador')", [tecnico.id, pro]);
    const atleta = async (equipe: string) => {
      // Mesmo nome em duas equipes. O escopo é decidido pelo identificador do elenco.
      const a = (await db.one<{ id: number }>("INSERT INTO squad (nome) VALUES ($1) RETURNING id", ["Atleta " + tag]))!;
      await db.query("INSERT INTO fut_vinculos (atleta_id,equipe_id,temporada,inicio,motivo) VALUES ($1,$2,2027,'2027-01-01','cadastro')", [a.id, equipe]);
      return a.id;
    };
    atletaPro = await atleta(pro);
    atletaBase = await atleta(base);
    await db.query(
      `INSERT INTO dm_cases (atleta_id,jogador,conduta,diagnostico,observacoes,estagio,previsao_retorno)
       VALUES ($1,$3,$4,$5,$6,'Reabilitação','2027-01-22'),($2,$3,$7,$5,$6,'Reabilitação','2027-01-20'),
              (NULL,$3,$7,$5,$6,'Reabilitação','2027-01-20')`,
      [atletaPro, atletaBase, "Atleta " + tag, conduta, diagnostico, anotacao, fora],
    );
    await db.query(
      `INSERT INTO dm_logs (atleta_id,jogador,tipo_trabalho,data,hd,observacoes,periodo,pre_pos)
       VALUES ($1,$3,'Recovery','2027-01-10',$4,$5,'Manhã','Pré Treino'),
              ($1,$3,'Avaliação','2026-12-10',$4,$5,'Manhã','Pré Treino'),
              ($2,$3,$6,'2027-01-10',$4,$5,'Manhã','Pré Treino'),
              (NULL,$3,$6,'2027-01-10',$4,$5,'Manhã','Pré Treino')`,
      [atletaPro, atletaBase, "Atleta " + tag, diagnostico, anotacao, fora],
    );
  });

  afterAll(async () => { await db?.encerrarPool(); });

  it("mostra a conduta e os atendimentos do atleta da equipe vinculada com o recorte de datas", async () => {
    const visao = await consultar(tecnico, { ...f, atleta: atletaPro, equipe: pro });
    expect(visao?.acompanhamentos).toMatchObject([{ atleta_id: atletaPro, conduta, estagio: "Reabilitação", previsao_retorno: "2027-01-22" }]);
    expect(visao?.atendimentos).toMatchObject([{ atleta_id: atletaPro, tipo_trabalho: "Recovery", data: "2027-01-10" }]);
    expect((await consultar(tecnico, { ...f, atleta: atletaPro, de: "2026-12-01", ate: "2026-12-31" }))?.atendimentos)
      .toMatchObject([{ atleta_id: atletaPro, tipo_trabalho: "Avaliação" }]);
    expect(JSON.stringify(await consultar(tecnico, f))).not.toMatch(new RegExp([diagnostico, anotacao, fora].join("|")));
  });

  it("impede consulta direta de outra equipe ou atleta, inclusive quando o nome é o mesmo", async () => {
    expect(await consultar(tecnico, { ...f, equipe: base })).toBeNull();
    expect(await consultar(tecnico, { ...f, atleta: atletaBase })).toBeNull();
    expect(await consultar(semEquipe, f)).toMatchObject({ atletas: [], acompanhamentos: [], atendimentos: [] });
    await expect(consultar({ ...tecnico, perfil: "financeiro" }, f)).rejects.toThrow(/não consulta/);
  });
});
