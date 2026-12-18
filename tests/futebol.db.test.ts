/**
 * Etapa 9 com banco real (TEST_DATABASE_URL): promoção da Base ao Profissional no mesmo cadastro, sessão com
 * exercícios que aparece na agenda (mesmo registro), e treinador de uma categoria que vê só a própria equipe.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type Perfil = "presidencia" | "executivo" | "comissao" | "juridico" | "saude";
type U = { id: string; email: string; nome: string; perfil: Perfil; trocar_senha: boolean };

describe.skipIf(!URL)("futebol no banco", () => {
  let db: typeof import("@/server/db");
  let el: typeof import("@/server/futebol/elenco");
  let pg: typeof import("@/server/futebol/programacao");
  let ct: typeof import("@/server/juridico/contratos");
  const u: Record<string, U> = {};
  let ent: string, pro: string, sub20: string, sub17: string, joia: number, outro: number, suf: string;
  const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    el = await import("@/server/futebol/elenco");
    pg = await import("@/server/futebol/programacao");
    ct = await import("@/server/juridico/contratos");
    suf = randomUUID().slice(0, 6);
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: Perfil, nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.exec = await mk("executivo", "Executivo");
    u.t20 = await mk("comissao", "Treinador Sub-20");
    u.tpro = await mk("comissao", "Treinador Profissional");
    u.semEq = await mk("comissao", "Auxiliar sem equipe");
    u.pres=await mk("presidencia","Direção");u.jur = await mk("juridico", "Advogada");
    const eq = async (c: string) => (await db.one<{ id: string }>("SELECT id FROM fut_equipes WHERE codigo = $1", [c]))!.id;
    pro = await eq("PRO"); sub20 = await eq("SUB20"); sub17 = await eq("SUB17");
    await el.salvarComissao(u.exec, sub20, u.t20.id, "treinador");
    await el.salvarComissao(u.exec, pro, u.tpro.id, "treinador");
    const atleta = async (nome: string, pos: string, nasc: string) => (await db.one<{ id: number }>("INSERT INTO squad (nome, posicao, data_nascimento) VALUES ($1,$2,$3) RETURNING id", [`${nome} ${suf}`, pos, nasc]))!.id;
    joia = await atleta("Joia da Base", "Meia", "2008-05-20");
    outro = await atleta("Lateral Profissional", "Lateral Esquerdo", "1998-02-01");
    await el.vincularNovoAtleta(u.exec, joia, sub20, 2027);
    await el.vincularNovoAtleta(u.exec, outro, pro, 2027);
  });
  afterAll(async () => { await db?.encerrarPool(); });

  it("promove da Base ao Profissional mantendo o mesmo cadastro e o histórico", async () => {
    const antes = Number((await db.one<{ n: string }>("SELECT COUNT(*) n FROM squad"))!.n);
    const chave = randomUUID();
    const d = el.Movimentacao.parse({ equipe_id: pro, temporada: 2027, data: hoje(), observacao: "Subiu após o Goiano Sub-20", chave });
    await expect(el.moverAtleta(u.t20, joia, d)).rejects.toThrow(/executivo/);
    const r = await el.moverAtleta(u.exec, joia, d);
    expect(r).toMatchObject({ repetido: false, motivo: "promocao" });
    expect(await el.moverAtleta(u.exec, joia, d)).toMatchObject({ id: r.id, repetido: true });
    expect(Number((await db.one<{ n: string }>("SELECT COUNT(*) n FROM squad"))!.n)).toBe(antes);
    const a = (await el.obterAtleta(u.exec, joia))!;
    expect(a.atual).toMatchObject({ equipe: "Profissional", temporada: 2027 });
    expect(a.vinculos.map((v) => [v.equipe, v.motivo, v.fim ? "fechado" : "aberto"])).toEqual([["Profissional", "promocao", "aberto"], ["Sub-20", "cadastro", "fechado"]]);
    // Idade acima da categoria: não volta para o Sub-17.
    await expect(el.moverAtleta(u.exec, joia, { ...d, equipe_id: sub17, chave: randomUUID() })).rejects.toThrow(/acima da idade/);
    // O treinador do Sub-20 deixa de ver o atleta promovido; o do Profissional passa a ver.
    expect((await el.elenco(u.t20, [sub20])).some((x) => x.id === joia)).toBe(false);
    expect((await el.elenco(u.tpro, [pro])).find((x) => x.id === joia)).toMatchObject({ promovido: true, slot: "MEIA" });
  });

  let sessao: string;
  it("monta uma sessão com exercícios (um da biblioteca) e ela aparece na agenda, no mesmo registro", async () => {
    const ex = await pg.salvarExercicio(u.tpro, null, pg.ExercicioEntrada.parse({ equipe_id: pro, tipo: "campo", titulo: "Rondo 4x2", categoria: "Rondo / posse", minutos: 12 }));
    const d = pg.SessaoEntrada.parse({
      equipe_id: pro, data: hoje(), horario: "09:30", tipo: "campo", valencia: "tatico", objetivo: "Pressão pós-perda", local: "CT", chave_envio: randomUUID(),
      blocos: [{ exercicio_id: ex, titulo: "Rondo 4x2", categoria: "Rondo / posse", minutos: 12 }, { titulo: "Jogo reduzido 6x6 com transição", fase: "Transição defensiva", minutos: 25, espaco: "40x30 m" }],
    });
    sessao = await pg.salvarSessao(u.tpro, null, d);
    expect(await pg.salvarSessao(u.tpro, null, d)).toBe(sessao);
    const ag = await pg.agenda(u.tpro, { de: hoje(), ate: hoje() });
    const s = ag.sessoes.find((x) => x.id === sessao)!;
    expect(s).toMatchObject({ equipe: "Profissional", horario: "09:30", minutos: 37, valencia: "tatico" });
    expect(s.blocos.map((b) => b.titulo)).toEqual(["Rondo 4x2", "Jogo reduzido 6x6 com transição"]);
    expect((await db.one<{ n: string }>("SELECT COUNT(*) n FROM fut_sessoes WHERE id = $1", [sessao]))!.n).toBe("1");
    // Editar a sessão muda o que a agenda mostra (não há cópia).
    await pg.salvarSessao(u.tpro, sessao, { ...d, objetivo: "Pressão pós-perda e saída pelo corredor" });
    expect((await pg.agenda(u.tpro, { de: hoje(), ate: hoje() })).sessoes.find((x) => x.id === sessao)!.objetivo).toBe("Pressão pós-perda e saída pelo corredor");
    // Jogo amanhã: hoje vira MD-1.
    const amanha = new Date(Date.parse(`${hoje()}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
    await pg.salvarJogo(u.tpro, null, pg.JogoEntrada.parse({ equipe_id: pro, data: amanha, adversario: `Adversário ${suf}`, competicao: "Série D", chave_envio: randomUUID() }));
    expect((await pg.agenda(u.tpro, { de: hoje(), ate: amanha })).md[pro][hoje()]).toBe("MD-1");
  });

  it("treinador de uma categoria vê só a própria equipe", async () => {
    expect((await el.minhasEquipes(u.t20)).map((e) => e.nome)).toEqual(["Sub-20"]);
    expect((await el.minhasEquipes(u.semEq))).toEqual([]);
    expect((await el.minhasEquipes(u.exec)).length).toBeGreaterThanOrEqual(4);
    // Não lê nem edita a sessão do Profissional, não programa para outra equipe e não vê a agenda dela.
    expect(await pg.obterSessao(u.t20, sessao)).toBeNull();
    await expect(pg.salvarSessao(u.t20, sessao, pg.SessaoEntrada.parse({ equipe_id: sub20, data: hoje(), blocos: [], chave_envio: randomUUID() }))).rejects.toThrow(/não encontrada/);
    await expect(pg.salvarSessao(u.t20, null, pg.SessaoEntrada.parse({ equipe_id: pro, data: hoje(), blocos: [], chave_envio: randomUUID() }))).rejects.toThrow(/não encontrada/);
    expect((await pg.agenda(u.t20, { de: hoje(), ate: hoje() })).sessoes.some((s) => s.equipe_id === pro)).toBe(false);
    expect(await el.elenco(u.t20, [pro])).toEqual([]);
    expect(await el.obterAtleta(u.t20, outro)).toBeNull();
    // A lista do Elenco existente (API /api/squad) também filtra pela equipe.
    const vis = (await el.atletasVisiveis(u.t20))!;
    expect(vis.includes(outro) || vis.includes(joia)).toBe(false);
    expect(await el.atletasVisiveis(u.exec)).toBeNull();
    // Comissão não vê contratos do atleta.
    expect((await el.obterAtleta(u.tpro, outro))!.contratos).toEqual([]);
    expect((await el.obterAtleta(u.tpro, outro))!.ve_contratos).toBe(false);
  });

  it("contrato de imagem gerado pela ficha do atleta fica ligado a ele (registro de origem no Jurídico)", async () => {
    const parceiro = (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis) VALUES ('PF',$1,$2,'{atleta}') RETURNING id",
      [`Lateral Profissional ${suf}`, String(Math.floor(Math.random() * 1e11)).padStart(11, "0")]))!.id;
    await el.definirParceiro(u.exec, outro, parceiro);
    const tipo = (await db.one<{ id: string }>("SELECT id FROM jur_tipos WHERE codigo = 'imagem_atleta'"))!.id;
    const k = await ct.criarContrato(u.jur, ct.ContratoEntrada.parse({
      tipo_id: tipo, entidade_id: ent, atleta_id: outro, partes: [{ parceiro_id: parceiro, papel: "Cedente" }], objeto: "Cessão de imagem do atleta",
      vigencia_inicio: "2027-01-01", vigencia_fim: "2027-12-31", valor_total: 24000, parcelas_qtd: 12, primeiro_vencimento: "2027-01-10", chave_envio: randomUUID(),
    }));
    const a = (await el.obterAtleta(u.exec, outro))!;
    expect(a.contratos).toEqual([]);
    expect((await db.one("SELECT atleta_id FROM fut_contratos_atleta WHERE contrato_id=$1",[k.id]))?.atleta_id).toEqual(outro);
    await expect(el.vincularContrato(u.pres, joia, k.id)).rejects.toThrow(/outro atleta/);
  });
});
