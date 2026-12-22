import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { lerFormularioCrac, notaCrac } from "@/lib/fisiologia/formulario-crac";
import { hojeBR } from "@/lib/periodo";
import type { Usuario } from "@/server/auth";

const cabecalho = ["Carimbo de data/hora", "Atleta:", "Atividade:", "Fadiga", "Qualidade do Sono", "Dor Muscular Geral",
  "Nível de Estresse", "Humor", "Está sentindo dor localizada em um dos pontos  acima?", "Dor Localizada:", "Cor da Urina",
  "Percepção Subjetiva de Esforço:", "Tempo da Sessão em minutos (somente números)"];
const tsv = (...linhas: string[][]) => [cabecalho, ...linhas].map((r) => r.join("\t")).join("\n");
const pre = (dia: string, nome: string, nota: string, hora = "07:45") =>
  [`${dia} ${hora}`, nome, "Pré-Atividade", nota, nota, nota, nota, nota, "Sim", '"A - Abdome, 10 - Panturrilha Esquerdo"', "2", "", ""];
const pos = (dia: string, nome: string, pse: string, minutos: string) =>
  [`${dia} 23:45:00`, nome, "Pós-Atividade", "", "", "", "", "", "", "", "", pse, minutos];

it("lê o TSV do Forms, mantém a data local e preserva a escala favorável do Ângelo", () => {
  const { respostas } = lerFormularioCrac(tsv(pre("11/12/2026", "Atleta 1", "5"), pos("11/12/2026", "Atleta 1", "0", "90")));
  expect(respostas[0].prontidao?.locais).toEqual(["A - Abdome", "10 - Panturrilha Esquerdo"]);
  expect(notaCrac(respostas[0].prontidao!)).toBe(1);
  expect(respostas[1]).toMatchObject({ data: "2026-12-11", momento: "pos", pse: 0, minutos: 90, prontidao: null });
});

it("aceita a planilha sem respostas e não inventa a nota de um pré incompleto", () => {
  expect(lerFormularioCrac(tsv()).respostas).toHaveLength(0);
  const linha = pre("11/12/2026", "Atleta 1", "4");
  linha[4] = "";
  const resultado = lerFormularioCrac(tsv(linha));
  expect(resultado.incompletas).toBe(1);
  expect(notaCrac(resultado.respostas[0].prontidao!)).toBeNull();
  expect(() => lerFormularioCrac(tsv(pre("31/02/2027", "Atleta", "3")))).toThrow();
});

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("Sincronização da planilha do CRAC", () => {
  let db: typeof import("@/server/db");
  let sincronizar: typeof import("@/server/fisiologia/formulario-crac")["atualizarFormularioCrac"];
  let bem: typeof import("@/server/fisiologia/bemestar");
  let atleta: number;
  let pro: string;
  const dia = hojeBR().iso;
  const carimbo = dia.split("-").reverse().join("/");
  const tag = randomUUID().slice(0, 8);
  const nome = "João " + tag;
  const semVinculo = "Recém-chegado " + tag;
  const homonimo = "Homônimo " + tag;
  const admin: Usuario = { id: randomUUID(), nome: "Teste", email: "teste@example.local", perfil: "admin", trocar_senha: false };

  async function cadastrar(nome: string) {
    const a = (await db.one<{ id: number }>("INSERT INTO squad (nome) VALUES ($1) RETURNING id", [nome]))!;
    await db.query("INSERT INTO fut_vinculos (atleta_id,equipe_id,temporada,inicio,motivo) VALUES($1,$2,2027,$3,'cadastro')", [a.id, pro, dia]);
    return a.id;
  }

  beforeAll(async () => {
    if (!["127.0.0.1", "localhost"].includes(new URL(url!).hostname)) throw new Error("Use um banco de teste local.");
    process.env.DATABASE_URL = url;
    vi.stubEnv("CRAC_BEM_ESTAR_TSV", "https://docs.google.com/spreadsheets/d/e/teste/pub?output=tsv");
    db = await import("@/server/db");
    sincronizar = (await import("@/server/fisiologia/formulario-crac")).atualizarFormularioCrac;
    bem = await import("@/server/fisiologia/bemestar");
    pro = (await db.one<{ id: string }>("SELECT id FROM fut_equipes WHERE codigo='PRO'"))!.id;
    atleta = await cadastrar(nome);
    await cadastrar(homonimo);
    await cadastrar(homonimo);
  });

  afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await db?.encerrarPool(); });

  it("reconhece o nome único, atualiza a fase mais recente e reconcilia respostas após o cadastro", async () => {
    const conteudo = tsv(
      pre(carimbo, nome, "4", "08:15"),
      pre(carimbo, nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase(), "2", "07:45"),
      pos(carimbo, nome, "0", "80"),
      pre(carimbo, semVinculo, "5"),
      pre(carimbo, homonimo, "3"),
    );
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(conteudo));
    await db.query("INSERT INTO fis_bem_estar (atleta_id,data,momento,sono,recuperacao) VALUES($1,$2,'pre',10,10)", [atleta, dia]);
    await db.query("UPDATE fis_bem_estar_crac_sincronia SET tentativa_em=NULL WHERE id");
    const estado = await sincronizar(admin);
    expect(estado).toMatchObject({ respostas: 5, erro: false, sem_vinculo: expect.arrayContaining([semVinculo, homonimo]) });
    const linha = (await bem.bemEstarDoDia(admin, dia)).find((x) => x.atleta_id === atleta);
    expect(linha).toMatchObject({ pre: { nota: 0.8, crac: { fadiga: 4 } }, pos: { pse: 0, duracao_min: 80, carga: 0 } });
    expect((await bem.bemEstarDoAtleta(admin, atleta))[0]).toMatchObject({ data: dia, nota: 0.8, carga: 0 });
    const novo = await cadastrar(semVinculo);
    await db.query("UPDATE fis_bem_estar_crac_sincronia SET tentativa_em=NULL WHERE id");
    expect((await sincronizar(admin, true))?.sem_vinculo).toEqual([homonimo]);
    expect((await bem.bemEstarDoAtleta(admin, novo))[0]?.nota).toBe(1);
    expect(await db.query("SELECT momento FROM fis_bem_estar_crac WHERE atleta_id=$1", [atleta])).toHaveLength(2);
    expect(await db.query("SELECT sono FROM fis_bem_estar WHERE atleta_id=$1", [atleta])).toHaveLength(1);
    fetchMock.mockRejectedValueOnce(new Error("rede indisponível"));
    await db.query("UPDATE fis_bem_estar_crac_sincronia SET tentativa_em=NULL WHERE id");
    expect(await sincronizar(admin, true)).toMatchObject({ erro: true, respostas: 5 });
    expect((await bem.bemEstarDoAtleta(admin, atleta))[0]?.nota).toBe(0.8);
  });

  it("confere reenvios na fonte e usa o último horário por atleta e momento, sem inverter a escala", async () => {
    const { enviosDoFormulario } = await import("@/server/fisiologia/formulario-crac");
    const id = await cadastrar("Teste de reenvio " + tag);
    const atletaNome = "Teste de reenvio " + tag;
    const anterior = pre(carimbo, atletaNome, "5", "07:02:05");
    const teste = pre(carimbo, atletaNome, "1", "07:02:07");
    const retificacao = pre(carimbo, atletaNome, "5", "07:03:00");
    const depois = pos(carimbo, atletaNome, "9", "90");
    let origem = tsv(teste, depois, anterior, pre(carimbo, nome, "4", "10:00"));
    const mock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(origem));
    async function reler() {
      await db.query("UPDATE fis_bem_estar_crac_sincronia SET tentativa_em=NULL WHERE id");
      expect(await sincronizar(admin, true)).toMatchObject({ consultou: true, erro: false });
      return (await bem.bemEstarDoDia(admin, dia)).find(l => l.atleta_id === id);
    }
    expect(await reler()).toMatchObject({
      pre: { nota: 0.2, faixa: "critico", hora: "07:02:07" },
      pos: { pse: 9, carga: 810, hora: "23:45:00" }
    });
    expect(await sincronizar(admin, true)).toMatchObject({ consultou: false });
    expect(await enviosDoFormulario(admin,id,dia,"pre")).toEqual([
      { hora:"07:02:07", nota:0.2, notas:[1,1,1,1,1], pse:null, minutos:null },
      { hora:"07:02:05", nota:1, notas:[5,5,5,5,5], pse:null, minutos:null }
    ]);
    expect(await enviosDoFormulario(admin,id,dia,"pos")).toMatchObject([{ hora:"23:45:00", pse:9, minutos:90 }]);
    expect(await enviosDoFormulario(admin,id,"2000-01-01","pre")).toEqual([]);
    origem = tsv(retificacao, teste, anterior, depois);
    expect(await reler()).toMatchObject({ pre:{ nota:1, faixa:"apto", hora:"07:03:00" },pos:{pse:9} });
    expect((await bem.bemEstarDoAtleta(admin,id))[0]).toMatchObject({nota:1, faixa:"apto", horaPre:"07:03:00",horaPos:"23:45:00"});
    origem = tsv(teste, anterior);
    expect(await reler()).toMatchObject({ pre:{ nota:1, hora:"07:03:00" } });
    mock.mockClear();
    for (const perfil of ["financeiro","comissao","presidencia","executivo","saude"] as const) {
      await expect(enviosDoFormulario({...admin,perfil},id,dia,"pre")).rejects.toThrow();
    }
    const [duplicado] = await db.query<{id:number}>("SELECT id FROM squad WHERE nome=$1",[homonimo]);
    await expect(enviosDoFormulario(admin,duplicado.id,dia,"pre")).rejects.toThrow("identificação única");
    expect(mock).not.toHaveBeenCalled();
  });
});
