/**
 * Etapa 10 com banco real (TEST_DATABASE_URL), só com atletas fictícios:
 * - caso no DM com visões distintas para médico e comissão (disponibilidade sem campo clínico, escopo por equipe);
 * - importação de CSV de GPS com prévia de nomes, acumulado semanal e reimportação sem duplicar;
 * - bem-estar com detalhe só para os profissionais;
 * - consumo de materiais do DM baixando o estoque uma vez, sem informação clínica na movimentação.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { podeArea, permite } from "@/lib/permissoes";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type Perfil = "executivo" | "comissao" | "saude" | "fisiologia" | "almoxarifado";
type U = { id: string; email: string; nome: string; perfil: Perfil; trocar_senha: boolean };

describe.skipIf(!URL)("saúde e fisiologia no banco", () => {
  let db: typeof import("@/server/db");
  let el: typeof import("@/server/futebol/elenco");
  let disp: typeof import("@/server/saude/disponibilidade");
  let gps: typeof import("@/server/fisiologia/gps");
  let be: typeof import("@/server/fisiologia/bemestar");
  let cm: typeof import("@/server/saude/consumos");
  let est: typeof import("@/server/estoque");
  const u: Record<string, U> = {};
  let ent: string, pro: string, sub20: string, suf: string, gabriel: number, rafael: number, caio: number, csv: string;
  const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    el = await import("@/server/futebol/elenco");
    disp = await import("@/server/saude/disponibilidade");
    gps = await import("@/server/fisiologia/gps");
    be = await import("@/server/fisiologia/bemestar");
    cm = await import("@/server/saude/consumos");
    est = await import("@/server/estoque");
    suf = randomUUID().slice(0, 6);
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: Perfil, nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.exec = await mk("executivo", "Executivo");
    u.medico = await mk("saude", "Medico");
    u.fis = await mk("fisiologia", "Fisiologista");
    u.t20 = await mk("comissao", "Treinador Sub-20");
    u.tpro = await mk("comissao", "Treinador Profissional");
    u.almox = await mk("almoxarifado", "Almoxarife");
    const eq = async (c: string) => (await db.one<{ id: string }>("SELECT id FROM fut_equipes WHERE codigo = $1", [c]))!.id;
    pro = await eq("PRO"); sub20 = await eq("SUB20");
    await el.salvarComissao(u.exec, sub20, u.t20.id, "treinador");
    await el.salvarComissao(u.exec, pro, u.tpro.id, "treinador");
    const atleta = async (nome: string, pos: string) => (await db.one<{ id: number }>("INSERT INTO squad (nome, posicao, data_nascimento) VALUES ($1,$2,'2007-03-10') RETURNING id", [nome, pos]))!.id;
    gabriel = await atleta(`Gabriel Souza ${suf}`, "Meia");
    rafael = await atleta(`Rafael Lima ${suf}`, "Zagueiro");
    caio = await atleta(`Caio Mendes ${suf}`, "Atacante");
    for (const a of [gabriel, rafael, caio]) await el.vincularNovoAtleta(u.exec, a, sub20, 2027);
    csv = readFileSync(path.join(__dirname, "fixtures/catapult-teste.csv"), "utf8")
      .replace(/Gabriel Souza/g, `Gabriel Souza ${suf}`).replace(/R\. Lima/g, `R. Lima ${suf}`)
      .replace(/Caio Mendes Pereira/g, `Caio Mendes Pereira ${suf}`).replace(/Atleta Desconhecido/g, `Atleta Desconhecido ${suf}`);
  });
  afterAll(async () => { await db?.encerrarPool(); });

  it("permissões: executivo consulta o DM e a comissão acompanha a disponibilidade", () => {
    for (const p of ["comissao", "executivo", "presidencia", "fisiologia"] as const) {
      expect(podeArea(p, "dm", "ler")).toBe(p === "executivo" || p === "presidencia");
      expect(podeArea(p, "dm", "editar")).toBe(false);
      expect(permite(p, "sau.saude", "clinico")).toBe(false);
      expect(permite(p, "sau.saude", "disponibilidade")).toBe(true);
    }
    expect(podeArea("saude", "dm", "editar")).toBe(true);
    expect(permite("saude", "sau.saude", "clinico")).toBe(true);
    expect(permite("comissao", "sau.saude", "bem_estar")).toBe(false);
    expect(permite("comissao", "sau.saude", "bem_estar_ver")).toBe(true);
    expect(permite("fisiologia", "sau.saude", "importar")).toBe(true);
    expect(permite("comissao", "sau.saude", "importar")).toBe(false);
  });

  it("caso no DM: o médico vê o prontuário; a comissão vê só situação e previsão, e só da sua equipe", async () => {
    const caso = (await db.one<{ id: number }>(
      `INSERT INTO dm_cases (atleta_id, jogador, diagnostico, hd_texto, estagio, status, parte_corporal, conduta, previsao_retorno)
       VALUES ($1,$2,'Lesão muscular','Lesão grau 2 do reto femoral direito','Fase Aguda','Tratamento','Coxa','Crioterapia e repouso','2026-12-28') RETURNING id`,
      [gabriel, `Gabriel Souza ${suf}`]))!.id;
    await db.transaction((c) => disp.registrarDisponibilidade(c, u.medico.id, gabriel, "caso"));
    const doTreinador = await disp.disponibilidade(u.t20);
    const g = doTreinador.find((x) => x.atleta_id === gabriel)!;
    expect(g).toMatchObject({ situacao: "indisponivel", previsao_retorno: "2026-12-28", equipe: "Sub-20" });
    expect(Object.keys(g).sort()).toEqual(["atleta_id", "atualizado_em", "equipe", "equipe_id", "nome", "numero", "posicao", "previsao_retorno", "situacao"]);
    expect(JSON.stringify(doTreinador)).not.toMatch(/reto femoral|Lesão|Crioterapia|Coxa/);
    expect(doTreinador.find((x) => x.atleta_id === rafael)!.situacao).toBe("disponivel");
    // Treinador do Profissional não vê atleta do Sub-20.
    expect((await disp.disponibilidade(u.tpro)).some((x) => x.atleta_id === gabriel)).toBe(false);
    // O DM fixa "treina com restrição": a comissão passa a ver isso, e o histórico guarda as mudanças.
    await db.query("UPDATE dm_cases SET disponibilidade = 'restrito', estagio = 'Transição' WHERE id = $1", [caso]);
    await db.transaction((c) => disp.registrarDisponibilidade(c, u.medico.id, gabriel, "caso"));
    expect((await disp.disponibilidade(u.t20)).find((x) => x.atleta_id === gabriel)!.situacao).toBe("restrito");
    await db.query("DELETE FROM dm_cases WHERE id = $1", [caso]);
    await db.transaction((c) => disp.registrarDisponibilidade(c, u.medico.id, gabriel, "alta"));
    const h = await db.query<{ situacao: string; origem: string }>("SELECT situacao, origem FROM sau_disponibilidade_historico WHERE atleta_id = $1 ORDER BY id", [gabriel]);
    expect(h).toEqual([{ situacao: "indisponivel", origem: "caso" }, { situacao: "restrito", origem: "caso" }, { situacao: "disponivel", origem: "alta" }]);
    expect(disp.csvDisponibilidade(doTreinador)).not.toMatch(/Lesão|femoral/);
    await expect(disp.disponibilidade({ ...u.almox })).rejects.toThrow(/disponibilidade/);
    // Nome com um único atleta no cadastro vira o vínculo; nome repetido não.
    expect(await disp.atletaPeloNome(null, `  gabriel souza ${suf} `)).toBe(gabriel);
  });

  it("GPS: prévia com nomes sem correspondência, vínculo por atleta, acumulado e reimportação sem duplicar", async () => {
    const d = gps.PreviaGps.parse({ equipe_id: sub20, tipo: "Treino", periodo: "Manhã", data: "", titulo: `Treino teste ${suf}` });
    await expect(gps.previaGps(u.t20, "teste.csv", csv, d)).rejects.toThrow(/Importar GPS/);
    const id = await gps.previaGps(u.fis, "catapult-teste.csv", csv, d);
    const p = await gps.obterPreviaGps(u.fis, id);
    expect(p.imp.data).toBe("2026-12-08");
    const como = Object.fromEntries(p.linhas.map((l) => [l.nome.replace(` ${suf}`, ""), [l.atleta_id, l.como]]));
    expect(como["Gabriel Souza"]).toEqual([gabriel, "nome"]);
    expect(como["R. Lima"]).toEqual([rafael, "aproximado"]);
    expect(como["Atleta Desconhecido"]).toEqual([null, null]);
    // Sem escolher o nome desconhecido, não grava.
    await expect(gps.confirmarGps(u.fis, id, {}, {})).rejects.toThrow(/Escolha o atleta/);
    const mapa = { [`Atleta Desconhecido ${suf}`]: "ignorar", [`Caio Mendes Pereira ${suf}`]: String(caio) };
    const r = await gps.confirmarGps(u.fis, id, mapa, {});
    expect(r.repetido).toBe(false);
    expect(await gps.confirmarGps(u.fis, id, mapa, {})).toEqual({ sessao_id: r.sessao_id, repetido: true });
    const s = await gps.obterSessaoGps(u.t20, r.sessao_id);
    expect(s.total.map((x) => x.atleta_id).sort()).toEqual([gabriel, rafael, caio].sort());
    expect(s.linhas.filter((x) => x.atleta_id === gabriel).map((x) => x.bloco).sort()).toEqual(["", "Aquecimento", "Jogo reduzido"]);
    // Treinador do Profissional não abre a sessão do Sub-20.
    await expect(gps.obterSessaoGps(u.tpro, r.sessao_id)).rejects.toThrow(/não encontrada/);
    // Acumulado da semana: só a sessão inteira (sem somar os blocos).
    const sem = await gps.semanalGps(u.t20, { de: "2026-12-07", ate: "2026-12-13", equipe: sub20 });
    const g = sem.atletas.find((x) => x.atleta_id === gabriel)!;
    expect(g).toMatchObject({ distancia: 6120.5, hsr: 412.3, sprint: 88.1, n_sprints: 6, vel_max: 30.4, sessoes: 1 });
    // O vínculo do nome aproximado fica salvo para a próxima importação.
    expect((await db.one<{ atleta_id: number }>("SELECT atleta_id FROM fis_aliases WHERE nome_norm = $1", [`R LIMA ${suf.toUpperCase()}`]))?.atleta_id).toBe(rafael);
    // Reimportar o mesmo arquivo (até com outro nome) não cria outra sessão.
    await expect(gps.previaGps(u.fis, "outro-nome.csv", csv, d)).rejects.toThrow(/já foi importado/);
    await expect(gps.previaGps(u.fis, "com-crlf.csv", csv.replace(/\n/g, "\r\n"), d)).rejects.toThrow(/já foi importado/);
    expect(Number((await db.one<{ n: string }>("SELECT count(*) n FROM fis_sessoes WHERE titulo = $1", [`Treino teste ${suf}`]))!.n)).toBe(1);
    // Outro treino na semana entra no acumulado.
    const csv2 = csv.replace("Date: 08/12/2026", "Date: 10/12/2026").replace(/"6120.5"/, '"5000"').replace(/"30.4"/, '"31.2"');
    const id2 = await gps.previaGps(u.fis, "treino2.csv", csv2, { ...d, titulo: `Treino 2 ${suf}` });
    await gps.confirmarGps(u.fis, id2, { [`Atleta Desconhecido ${suf}`]: "ignorar", [`Caio Mendes Pereira ${suf}`]: String(caio) }, {});
    const sem2 = await gps.semanalGps(u.t20, { de: "2026-12-07", ate: "2026-12-13", equipe: sub20 });
    expect(sem2.atletas.find((x) => x.atleta_id === gabriel)).toMatchObject({ distancia: 11120.5, vel_max: 31.2, sessoes: 2 });
  });

  it("bem-estar: a fisiologia registra; a comissão consulta as respostas (incluindo dor, local e peso), sem editar", async () => {
    const dia = hoje();
    await be.registrarBemEstar(u.fis, be.BemEstarEntrada.parse({ atleta_id: gabriel, data: dia, momento: "pre", sono: 4, horas_sono: 5, recuperacao: 5, urina: 6, dor: 6, dor_local: "Posterior de coxa", peso: 72 }));
    await be.registrarBemEstar(u.fis, be.BemEstarEntrada.parse({ atleta_id: gabriel, data: dia, momento: "pos", pse: 7, duracao_min: 80 }));
    // Registrar de novo o mesmo dia e momento corrige, não duplica.
    await be.registrarBemEstar(u.fis, be.BemEstarEntrada.parse({ atleta_id: gabriel, data: dia, momento: "pos", pse: 8, duracao_min: 80 }));
    await expect(be.registrarBemEstar(u.t20, be.BemEstarEntrada.parse({ atleta_id: gabriel, data: dia, momento: "pos", pse: 5 }))).rejects.toThrow(/Registrar bem-estar/);
    const prof = (await be.bemEstarDoDia(u.fis, dia)).find((x) => x.atleta_id === gabriel)!;
    expect(prof.pre).toMatchObject({ faixa: "critico", dor: 6, dor_local: "Posterior de coxa", peso: 72 });
    expect(prof.pos).toMatchObject({ pse: 8, carga: 640 });
    const com = (await be.bemEstarDoDia(u.t20, dia)).find((x) => x.atleta_id === gabriel)!;
    expect(com.pre).toMatchObject({ faixa: "critico", dor: 6, dor_local: "Posterior de coxa", peso: 72, sono: 4 });
    expect(com.pos).toMatchObject({ pse: 8, carga: 640, dor: null });
    expect((await be.bemEstarDoDia(u.tpro, dia)).some((x) => x.atleta_id === gabriel)).toBe(false);
    expect(Number((await db.one<{ n: string }>("SELECT count(*) n FROM fis_bem_estar WHERE atleta_id = $1 AND data = $2", [gabriel, dia]))!.n)).toBe(2);
  });

  it("materiais do DM: baixa o estoque uma vez na confirmação, sem dado clínico na movimentação", async () => {
    const dm = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Departamento médico'"))!.id;
    const item = await est.criarItem(u.almox, { codigo: `FITA-${suf.toUpperCase()}`, descricao: "Fita de bandagem 5 cm", unidade: "un", categoria: "Material médico", estoque_minimo: 0, custo_referencia: 12 });
    await est.registrarEntradaAvulsa(u.almox, est.EntradaAvulsa.parse({ item_id: item, local_id: dm, origem_tipo: "saldo_inicial", quantidade: 10, data_movimento: hoje(), chave_envio: randomUUID() }));
    const caso = (await db.one<{ id: number }>("INSERT INTO dm_cases (atleta_id, jogador, diagnostico, status) VALUES ($1,$2,'Entorse de tornozelo','Tratamento') RETURNING id", [rafael, `Rafael Lima ${suf}`]))!.id;
    const chave = randomUUID();
    const dados = cm.ConsumoEntrada.parse({ data: hoje(), local_id: dm, caso_id: caso, itens: [{ item_id: item, quantidade: 3 }], chave_envio: chave });
    await expect(cm.criarConsumo(u.t20, dados)).rejects.toThrow(/Materiais do DM/);
    const id = await cm.criarConsumo(u.medico, dados);
    expect(await cm.criarConsumo(u.medico, dados)).toBe(id);
    const saldo = async () => (await db.one<{ s: number }>(`SELECT COALESCE(SUM(CASE WHEN tipo IN ('entrada','ajuste_entrada') THEN quantidade ELSE -quantidade END),0)::float s FROM est_movimentos WHERE item_id = $1 AND local_id = $2`, [item, dm]))!.s;
    expect(await saldo()).toBe(10); // rascunho não baixa
    expect(await cm.confirmarConsumo(u.medico, id)).toEqual({ repetido: false });
    expect(await cm.confirmarConsumo(u.medico, id)).toEqual({ repetido: true });
    expect(await saldo()).toBe(7);
    const mov = await db.query<Record<string, unknown>>("SELECT * FROM est_movimentos WHERE origem_id = $1", [id]);
    expect(mov).toHaveLength(1);
    expect(mov[0]).toMatchObject({ tipo: "saida", motivo: "consumo", destino_tipo: "outro" });
    expect(String(mov[0].destino_descricao)).toMatch(/^Departamento médico \(CM-\d{4}-\d{4}\)$/);
    expect(JSON.stringify(mov[0])).not.toMatch(/Rafael|Entorse|tornozelo/);
    // Mais do que o saldo: recusa sem baixar nada.
    const id2 = await cm.criarConsumo(u.medico, cm.ConsumoEntrada.parse({ data: hoje(), local_id: dm, itens: [{ item_id: item, quantidade: 50 }], chave_envio: randomUUID() }));
    await expect(cm.confirmarConsumo(u.medico, id2)).rejects.toThrow();
    expect(await saldo()).toBe(7);
  });
});
