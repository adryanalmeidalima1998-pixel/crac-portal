/**
 * Etapa 6 com banco real (TEST_DATABASE_URL): planilha comercial com duas abas, empresa repetida,
 * valor em pt-BR e linha sem patrocinador; reimportação sem duplicar; oportunidade com contrato e
 * contrapartidas; painel com valores confirmados pelo contrato e pelas baixas.
 */
import { randomUUID } from "node:crypto";
import writeXlsxFile from "write-excel-file/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type U = { id: string; email: string; nome: string; perfil: "comercial" | "juridico" | "presidencia" | "financeiro" | "almoxarifado"; trocar_senha: boolean };

describe.skipIf(!URL)("CRM comercial no banco", () => {
  let db: typeof import("@/server/db");
  let crm: typeof import("@/server/comercial/crm");
  let ct: typeof import("@/server/juridico/contratos");
  let fin: typeof import("@/server/finance/titulos");
  const u: Record<string, U> = {};
  let suf: string, arquivo: Buffer, ent: string, cc: string;
  // Temporada isolada por execução: a primeira sem oportunidades no banco de teste (sorteio colidia depois de muitas execuções).
  let T = 0;

  const cfg = () => crm.ConfigImportacao.parse({
    temporada: T,
    abas: [
      { nome: "Patrocínios 2027", linha_cabecalho: 1, mapa: { patrocinador: 0, documento: 1, contato: 2, cota: 3, etapa: 4, valor: 5, responsavel: 6, proximo_passo: 7, data_retorno: 8, contrapartidas: 9 } },
      { nome: "Renovações", linha_cabecalho: 0, mapa: { patrocinador: 1, cota: 0, etapa: 2, valor: 3, data_retorno: 4 } },
    ],
  });

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    crm = await import("@/server/comercial/crm");
    T = (await db.one<{ t: number }>("SELECT min(t)::int t FROM generate_series(2030, 2100) t WHERE NOT EXISTS (SELECT 1 FROM com_oportunidades o WHERE o.temporada = t)"))!.t;
    if (!T) throw new Error("Banco de teste sem temporada livre: recrie o banco de teste.");
    ct = await import("@/server/juridico/contratos");
    fin = await import("@/server/finance/titulos");
    suf = randomUUID().slice(0, 5).toUpperCase();
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    cc = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'FUT'"))!.id;
    const mk = async (perfil: U["perfil"], nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf.toLowerCase()}@t.local`, `${nome} ${suf}`, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome: `${nome} ${suf}`, perfil, trocar_senha: false } as U;
    };
    u.com = await mk("comercial", "Gerente Comercial");
    u.jur = await mk("juridico", "Advogada");
    u.pres = await mk("presidencia", "Presidente");
    u.fin = await mk("financeiro", "Financeiro");
    u.alm = await mk("almoxarifado", "Almoxarife");
    // Um patrocinador já cadastrado (com CNPJ) para provar que a importação reaproveita o parceiro.
    const cnpj = String(Math.floor(Math.random() * 1e14)).padStart(14, "0");
    await db.query("INSERT INTO parceiros (tipo_pessoa, nome, nome_fantasia, documento, papeis) VALUES ('PJ', $1, $2, $3, '{cliente}')",
      [`Auto Peças Catalão ${suf} Ltda`, `Auto Peças ${suf}`, cnpj]);
    const fmt = `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`;
    const s = (v: string) => ({ value: v });
    const aba1 = [
      [s("PLANILHA COMERCIAL 2027")],
      ["Empresa", "CNPJ", "Contato", "Cota", "Status", "Valor", "Responsável", "Próximo passo", "Retorno", "Contrapartidas"].map(s),
      [s(`Supermercado Bom Preço ${suf} Ltda`), s(""), s("João Lima"), s("Master"), s("Proposta enviada"), s("R$ 120.000,00"), s(`Gerente Comercial ${suf}`), s("Enviar minuta"), s("15/01/2027"), s("Placa de campo; Frente da camisa")],
      [s(`Auto Peças Catalão ${suf}`), s(fmt), s("Ana Souza"), s("Ouro"), s("negociação"), s("45.500,50"), s(""), s("Ajustar valor"), s("20/01/2027"), s("Manga da camisa")],
      [s(""), s(""), s("Carlos"), s("Prata"), s("contato"), s("10.000"), s(""), s(""), s(""), s("")],
      [s(`Farmácia Saúde ${suf}`), s(""), s(""), s("Bronze"), s("prospecção"), s("dez mil"), s(""), s(""), s(""), s("")],
    ];
    const aba2 = [
      ["Cota", "Patrocinador", "Etapa", "Valor (R$)", "Data de retorno"].map(s),
      [s("Master"), s(`SUPERMERCADO BOM PREÇO ${suf}`), s("Negociação"), s("130.000"), s("")],
      [s("Apoio"), s(`Posto Avenida ${suf}`), s("contato"), s("8.000,00"), s("2027-02-10")],
    ];
    arquivo = Buffer.from(await writeXlsxFile([{ sheet: "Patrocínios 2027", data: aba1 }, { sheet: "Renovações", data: aba2 }] as never).toBuffer());
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const nossas = () => db.query<{ numero: string; parceiro: string; cota: string; etapa: string; valor: string; data_retorno: string | null; contrato_id: string | null; id: string }>(
    `SELECT o.id, o.numero, pa.nome parceiro, o.cota, o.etapa, o.valor::text valor, to_char(o.data_retorno,'YYYY-MM-DD') data_retorno, o.contrato_id
     FROM com_oportunidades o JOIN parceiros pa ON pa.id = o.parceiro_id WHERE o.temporada = $1 AND pa.nome LIKE $2 ORDER BY pa.nome, o.cota`, [T, `%${suf}%`]);
  let bomPreco: string;

  it("prévia: duas abas, empresa repetida consolidada, valor brasileiro e linha sem patrocinador rejeitada", async () => {
    const abas = await crm.lerPlanilha("comercial.xlsx", arquivo);
    expect(abas.map((a) => a.nome)).toEqual(["Patrocínios 2027", "Renovações"]);
    const p = await crm.previaImportacao(u.com, "comercial.xlsx", arquivo, cfg());
    const por = (aba: string, linha: number) => p.linhas.find((l) => l.aba === aba && l.linha === linha)!;
    expect(p.resumo).toMatchObject({ criar: 3, atualizar: 0, repetida: 1, rejeitar: 2, parceiros_novos: 2 });
    expect(por("Patrocínios 2027", 3)).toMatchObject({ acao: "criar", parceiro: { novo: true }, cota: "Master" });
    expect(por("Patrocínios 2027", 4)).toMatchObject({ acao: "criar", parceiro: { novo: false, nome: `Auto Peças ${suf}` } });
    expect(por("Patrocínios 2027", 5)).toMatchObject({ acao: "rejeitar", motivos: ["Sem patrocinador."] });
    expect(por("Patrocínios 2027", 6)).toMatchObject({ acao: "rejeitar", motivos: ["Valor não reconhecido: dez mil."] });
    expect(por("Renovações", 2)).toMatchObject({ acao: "repetida", repetida_de: "Patrocínios 2027 linha 3" });
    expect(por("Patrocínios 2027", 3).contrapartidas_novas).toEqual(["Placa de campo", "Frente da camisa"]);
    // Prévia não grava nada.
    expect(await nossas()).toHaveLength(0);
    await expect(crm.previaImportacao(u.alm, "comercial.xlsx", arquivo, cfg())).rejects.toThrow(/perfil/);
  });

  it("confirmação cria as oportunidades, consolida a repetida e guarda o lote original", async () => {
    const chave = randomUUID();
    const r = await crm.confirmarImportacao(u.com, "comercial.xlsx", arquivo, cfg(), chave);
    expect(r).toMatchObject({ repetido: false, resumo: { criar: 3, rejeitar: 2, repetida: 1 } });
    expect(await crm.confirmarImportacao(u.com, "comercial.xlsx", arquivo, cfg(), chave)).toMatchObject({ id: r.id, repetido: true });
    const ops = await nossas();
    expect(ops.map((o) => [o.cota, o.etapa, o.valor, o.data_retorno])).toEqual([
      ["Ouro", "negociacao", "45500.50", "2027-01-20"],
      ["Apoio", "contato", "8000.00", "2027-02-10"],
      ["Master", "negociacao", "130000.00", "2027-01-15"], // a aba Renovações (depois) vale para etapa e valor; o retorno vazio não apaga
    ]);
    bomPreco = ops.find((o) => o.cota === "Master")!.id;
    const lote = (await crm.obterImportacao(u.com, r.id))!;
    expect(lote).toMatchObject({ arquivo: "comercial.xlsx", criadas: 3, rejeitadas: 2 });
    expect(lote.resultado.find((x) => x.aba === "Renovações" && x.linha === 2)).toMatchObject({ acao: "repetida", oportunidade: expect.stringMatching(/^OP-/) });
    expect(lote.abas[0].cabecalho.slice(0, 3)).toEqual(["Empresa", "CNPJ", "Contato"]);
    const orig = (await crm.arquivoImportacao(u.com, r.id))!;
    expect(Buffer.compare(orig.conteudo, arquivo)).toBe(0);
    const o = (await crm.obterOportunidade(u.com, bomPreco))!;
    expect(o.contrapartidas.map((x) => x.descricao).sort()).toEqual(["Frente da camisa", "Placa de campo"]);
    expect(o.historico[0]).toMatchObject({ acao: "criar", lote: r.numero });
    expect(o.responsavel).toBe(`Gerente Comercial ${suf}`);
    // O parceiro existente ganhou o papel de patrocinador; os novos foram cadastrados.
    expect((await db.one<{ p: string[] }>("SELECT papeis p FROM parceiros WHERE nome = $1", [`Auto Peças Catalão ${suf} Ltda`]))!.p).toContain("patrocinador");
  });

  it("reimportar o mesmo lote não duplica nem altera; mudança real vira atualização com histórico", async () => {
    const p = await crm.previaImportacao(u.com, "comercial.xlsx", arquivo, cfg());
    expect(p.resumo).toMatchObject({ criar: 0, atualizar: 0, sem_alteracao: 3, repetida: 1, rejeitar: 2, parceiros_novos: 0 });
    expect(p.lote_anterior?.numero).toMatch(/^IMP-/);
    await crm.confirmarImportacao(u.com, "comercial.xlsx", arquivo, cfg(), randomUUID());
    expect(await nossas()).toHaveLength(3);
    // Avanço manual + planilha antiga: a planilha não "desfaz" contratado nem apaga com célula vazia.
    await crm.mudarEtapa(u.com, bomPreco, "perdido", "Escolheu outro clube");
    const p2 = await crm.previaImportacao(u.com, "comercial.xlsx", arquivo, cfg());
    expect(p2.linhas.find((l) => l.aba === "Patrocínios 2027" && l.linha === 3)!.acao).toBe("sem_alteracao");
    await crm.mudarEtapa(u.com, bomPreco, "negociacao", null);
    await crm.atualizarOportunidade(u.com, bomPreco, crm.OportunidadeEntrada.parse({ parceiro_id: (await crm.obterOportunidade(u.com, bomPreco))!.parceiro_id, temporada: T, cota: "Master", valor: 125000 }));
    const p3 = await crm.previaImportacao(u.com, "comercial.xlsx", arquivo, cfg());
    expect(p3.linhas.find((l) => l.aba === "Patrocínios 2027" && l.linha === 3)).toMatchObject({ acao: "atualizar", alteracoes: { valor: [125000, 130000] } });
  });

  it("oportunidade no funil com proposta, tarefa, contrato e contrapartidas; painel com fontes", async () => {
    const card = (await crm.funil(u.com, { temporada: T })).find((x) => x.id === bomPreco)!;
    expect(card).toMatchObject({ etapa: "negociacao", contrapartidas: 2 });
    await crm.adicionarProposta(u.com, bomPreco, { valor: 128000, enviada_em: "2026-12-01", validade: "2026-12-31", descricao: "Master com LED" });
    await crm.adicionarTarefa(u.com, bomPreco, { descricao: "Ligar para o João", prazo: "2026-12-05", responsavel_id: null });
    await crm.adicionarContrapartida(u.com, bomPreco, { descricao: "Ativação no intervalo", quantidade: "4 jogos", prazo: "2027-03-01" });
    // Minuta de patrocínio gerada a partir da oportunidade: fica vinculada; assinada, a oportunidade vira "contratado".
    const tipo = (await db.one<{ id: string }>("SELECT id FROM jur_tipos WHERE codigo = 'patrocinio'"))!.id;
    const receita = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'receita') RETURNING id", [`Patrocínios ${suf}`]))!.id;
    await db.query("UPDATE jur_tipos SET condicao_ativacao = 'assinatura', natureza_id = $1, centro_custo_id = $2 WHERE id = $3", [receita, cc, tipo]);
    const o = (await crm.obterOportunidade(u.com, bomPreco))!;
    const k = (await ct.criarContrato(u.com, ct.ContratoEntrada.parse({
      tipo_id: tipo, entidade_id: ent, partes: [{ parceiro_id: o.parceiro_id, papel: "Patrocinador" }], objeto: "Cota Master temporada 2027", vigencia_inicio: "2026-01-01",
      vigencia_fim: "2026-12-31", valor_total: 128000, parcelas_qtd: 4, primeiro_vencimento: "2026-02-10", intervalo_meses: 3, oportunidade_id: bomPreco, chave_envio: randomUUID(),
    }))).id;
    expect((await crm.obterOportunidade(u.com, bomPreco))!.contrato?.numero).toMatch(/^CT-/);
    for (const [quem, a] of [[u.com, "enviar_revisao"], [u.jur, "revisar"], [u.pres, "aprovar"]] as const) await ct.executarAcao(quem, k, a);
    await ct.executarAcao(u.jur, k, "assinar", { data_assinatura: "2026-01-05" });
    // Primeira parcela paga.
    const t = (await db.one<{ id: string }>("SELECT titulo_id id FROM jur_contratos WHERE id = $1", [k]))!.id;
    const p1 = (await db.one<{ id: string }>("SELECT id FROM fin_parcelas WHERE titulo_id = $1 ORDER BY numero LIMIT 1", [t]))!.id;
    await fin.baixarParcela(u.fin, fin.NovaBaixa.parse({ parcela_id: p1, data_baixa: "2026-02-10", valor: 32000, chave_envio: randomUUID() }));
    const det = (await crm.obterOportunidade(u.com, bomPreco))!;
    expect(det.etapa).toBe("contratado");
    expect(det.contrato).toMatchObject({ status: "assinado", valor_titulo: 128000, recebido: 32000, em_aberto: 96000, parcelas: 4 });
    expect(det.contrapartidas.map((x) => x.descricao)).toEqual(expect.arrayContaining(["Placa de campo", "Frente da camisa", "Ativação no intervalo"]));
    expect(det.propostas[0]).toMatchObject({ versao: 1, valor: 128000, status: "enviada" });
    expect(det.historico.map((h) => h.acao)).toEqual(expect.arrayContaining(["criar", "etapa", "proposta", "minuta_gerada", "contrato_assinado"]));
    await expect(crm.atualizarContrapartida(u.com, bomPreco, det.contrapartidas[0].id, "entregue", "")).rejects.toThrow(/evidência/);
    await crm.atualizarContrapartida(u.com, bomPreco, det.contrapartidas[0].id, "entregue", "Foto do jogo de 10/02");
    const pn = await crm.painel(u.fin, { de: "2026-01-01", ate: "2026-12-31", temporada: T });
    expect(pn.contratos.find((x) => x.id === k)).toMatchObject({ valor: 128000, fonte: expect.stringMatching(/^título CR-/) });
    const numK = (await ct.obterContrato(u.jur, k))!.numero;
    expect(pn.recebido.filter((x) => x.contrato === numK).map((x) => x.valor)).toEqual([32000]);
    expect(pn.aReceber.filter((x) => x.titulo === pn.contratos.find((c) => c.id === k)!.fonte.replace("título ", "")).map((x) => x.saldo)).toEqual([32000, 32000, 32000]);
    expect(pn.negociacao.qtd).toBe(2); // Ouro e Apoio continuam abertas na temporada
    await expect(crm.adicionarTarefa(u.fin, bomPreco, { descricao: "x tarefa", prazo: null, responsavel_id: null })).rejects.toThrow(/perfil/);
  });
});
