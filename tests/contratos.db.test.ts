/**
 * Etapa 5 com banco real (TEST_DATABASE_URL): minutas de locação e patrocínio, Word e PDF, fluxo de
 * revisão e aprovação, ativação financeira idempotente, aditivo e distrato sobre as parcelas.
 */
import { randomUUID } from "node:crypto";
import { createElement, type ReactElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type Perfil = "presidencia" | "juridico" | "comercial" | "financeiro" | "executivo";
type U = { id: string; email: string; nome: string; perfil: Perfil; trocar_senha: boolean };

describe.skipIf(!URL)("contratos no banco", () => {
  let db: typeof import("@/server/db");
  let ct: typeof import("@/server/juridico/contratos");
  let docs: typeof import("@/server/juridico/documentos");
  let fin: typeof import("@/server/finance/titulos");
  const u: Record<string, U> = {};
  let ent: string, cc: string, receita: string, locatario: string, patrocinador: string, tipoLoc: string, tipoPat: string, suf: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    ct = await import("@/server/juridico/contratos");
    docs = await import("@/server/juridico/documentos");
    fin = await import("@/server/finance/titulos");
    suf = randomUUID().slice(0, 6);
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: Perfil, nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.jur = await mk("juridico", "Advogada");
    u.com = await mk("comercial", "Gerente comercial");
    u.pres = await mk("presidencia", "Presidente");
    u.fin = await mk("financeiro", "Financeiro");
    u.exec = await mk("executivo", "Executivo");
    cc = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'FUT'"))!.id;
    receita = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'receita') RETURNING id", [`Receitas comerciais ${suf}`]))!.id;
    const parc = async (nome: string, doc: string) =>
      (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis, cidade, uf) VALUES ('PJ',$1,$2,'{cliente,patrocinador}','Catalão','GO') RETURNING id",
        [`${nome} ${suf}`, doc]))!.id;
    const cnpj = () => String(Math.floor(Math.random() * 1e14)).padStart(14, "0");
    locatario = await parc("Academia Movimento Ltda", cnpj());
    patrocinador = await parc("Supermercado Bom Preço Ltda", cnpj());
    tipoLoc = (await db.one<{ id: string }>("SELECT id FROM jur_tipos WHERE codigo = 'locacao'"))!.id;
    tipoPat = (await db.one<{ id: string }>("SELECT id FROM jur_tipos WHERE codigo = 'patrocinio'"))!.id;
    await db.query("UPDATE jur_tipos SET natureza_id = $1, centro_custo_id = $2, condicao_ativacao = CASE codigo WHEN 'locacao' THEN 'inicio_vigencia' ELSE 'assinatura' END, regra_aditivo = 'substituir_abertas' WHERE codigo IN ('locacao','patrocinio')", [receita, cc]);
    await db.query("UPDATE jur_modelos SET ativo = false WHERE origem = 'juridico'");
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const base = (tipo: string, parte: string, papel: string, extra: object = {}) => ct.ContratoEntrada.parse({
    tipo_id: tipo, entidade_id: ent, partes: [{ parceiro_id: parte, papel, representante: "Maria Souza (sócia-administradora)" }],
    objeto: "Objeto do teste", vigencia_inicio: "2026-01-01", vigencia_fim: "2026-12-31", valor_total: 12000, parcelas_qtd: 12, primeiro_vencimento: "2026-01-10",
    intervalo_meses: 1, forma_pagamento: "Boleto bancário", reajuste: "IPCA a cada 12 meses", foro: "Catalão/GO", chave_envio: randomUUID(), ...extra,
  });
  const textoDaVersao = async (id: string, v: number) => {
    const r = await db.one<{ docx: Buffer }>("SELECT docx FROM jur_versoes WHERE contrato_id = $1 AND versao = $2", [id, v]);
    const b = docs.blocosDoDocx(r!.docx);
    // Valores em R$ usam espaço inseparável no documento; normaliza para comparar.
    return { ...b, blocos: b.blocos.map((x) => ({ ...x, texto: x.texto.replace(/\u00a0/g, " ") })) };
  };
  const titulosDo = (id: string) => db.query<{ id: string; numero: string; valor: string; cancelado: boolean }>(
    "SELECT id, numero, valor_total::text valor, cancelado_em IS NOT NULL cancelado FROM fin_titulos WHERE origem_tipo = 'contrato' AND origem_id = $1", [id]);
  const parcelasDo = async (tituloId: string) => (await db.query<{ numero: number; vencimento: string; valor: string; origem: string | null }>(
    `SELECT p.numero, to_char(p.vencimento,'YYYY-MM-DD') vencimento, p.valor::text valor, k.numero origem FROM fin_parcelas p LEFT JOIN jur_contratos k ON k.id = p.origem_contrato_id
     WHERE p.titulo_id = $1 ORDER BY p.vencimento, p.numero`, [tituloId]));

  let loc: string, pat: string;

  it("minuta de locação: Word preenchido com número, versão, partes e rascunho; nada no financeiro", async () => {
    const antes = Number((await db.one<{ n: string }>("SELECT COUNT(*) n FROM fin_titulos"))!.n);
    loc = (await ct.criarContrato(u.jur, base(tipoLoc, locatario, "Locatário", { objeto: "Locação da sala 2 do CT para academia, 80 m², uso comercial" }))).id;
    const k = (await ct.obterContrato(u.jur, loc))!;
    expect(k.numero).toMatch(/^CT-\d{4}-\d{4}$/);
    expect([k.status, k.versao_atual, k.ativacao_situacao]).toEqual(["rascunho", 1, "nao_ativado"]);
    const { blocos, cabecalho } = await textoDaVersao(loc, 1);
    const t = blocos.map((b) => b.texto).join("\n");
    expect(cabecalho).toBe(`${k.numero} · versão 1 · MINUTA · RASCUNHO PARA REVISÃO`);
    expect(t).toContain("MODELO DE DEMONSTRAÇÃO · NÃO APROVADO PELO JURÍDICO");
    expect(t).toContain("CONTRATO DE LOCAÇÃO DE ESPAÇO");
    expect(t).toContain(`Academia Movimento Ltda ${suf}`);
    expect(t).toContain("neste ato representado(a) por Maria Souza (sócia-administradora), doravante Locatário");
    expect(t).toContain("Locação da sala 2 do CT para academia, 80 m², uso comercial");
    expect(t).toContain("vigora de 01/01/2026 a 31/12/2026");
    expect(t).toContain("R$ 12.000,00 (doze mil reais), pago em 12 parcela(s) de R$ 1.000,00, com periodicidade mensal e primeiro vencimento em 10/01/2026");
    expect(t).not.toMatch(/\{[a-z_#/^]+\}/); // nenhum campo ficou sem preencher
    // PDF com o mesmo texto.
    const { MinutaPdf } = await import("@/server/pdf/minuta");
    const pdf = await renderToBuffer(createElement(MinutaPdf, { numero: k.numero, versao: 1, situacao: "Rascunho", blocos, gerado: "agora", demonstracao: true }) as unknown as ReactElement<DocumentProps>);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    // Anexo entra na versão atual e continua listado na versão seguinte.
    await ct.anexar(u.jur, loc, new File([new Uint8Array([37, 80, 68, 70])], "planta-sala-2.pdf", { type: "application/pdf" }), "Planta baixa");
    await ct.gerarVersao(u.jur, loc, "Incluída a planta como anexo");
    const v2 = (await textoDaVersao(loc, 2)).blocos.map((b) => b.texto).join("\n");
    expect(v2).toContain("Anexo: planta-sala-2.pdf · Planta baixa");
    const k2 = (await ct.obterContrato(u.jur, loc))!;
    expect(k2.versoes.map((v) => v.versao)).toEqual([2, 1]);
    expect(k2.anexos.map((a) => [a.nome, a.versao])).toEqual([["planta-sala-2.pdf", 1]]);
    expect(Number((await db.one<{ n: string }>("SELECT COUNT(*) n FROM fin_titulos"))!.n)).toBe(antes);
    expect(await titulosDo(loc)).toHaveLength(0);
  });

  it("minuta de patrocínio pelo comercial; comercial não faz locação; fluxo com papéis", async () => {
    await expect(ct.criarContrato(u.com, base(tipoLoc, locatario, "Locatário"))).rejects.toThrow(/não elabora/);
    pat = (await ct.criarContrato(u.com, base(tipoPat, patrocinador, "Patrocinador", {
      objeto: "Exposição da marca na frente da camisa de jogo e placas de campo na temporada 2026", clausulas_especificas: "Exclusividade no segmento de supermercados.",
    }))).id;
    const t = (await textoDaVersao(pat, 1)).blocos.map((b) => b.texto).join("\n");
    expect(t).toContain("CONTRATO DE PATROCÍNIO");
    expect(t).toContain("Exclusividade no segmento de supermercados.");
    expect(t).toContain("doravante Patrocinador");
    // Fluxo: comercial envia, jurídico revisa, presidência aprova, jurídico registra a assinatura.
    await ct.executarAcao(u.com, pat, "enviar_revisao");
    await expect(ct.executarAcao(u.com, pat, "revisar")).rejects.toThrow(/jurídico/);
    await ct.executarAcao(u.jur, pat, "devolver", { motivo: "Incluir a cláusula de exclusividade de forma mais clara" });
    expect((await ct.obterContrato(u.com, pat))!.status).toBe("rascunho");
    await ct.gerarVersao(u.com, pat, "Ajuste pedido pelo jurídico");
    await ct.executarAcao(u.com, pat, "enviar_revisao");
    await ct.executarAcao(u.jur, pat, "revisar");
    expect((await ct.obterContrato(u.jur, pat))!.versao_revisada).toBe(2);
    await expect(ct.executarAcao(u.jur, pat, "aprovar")).rejects.toThrow(/presidência/);
    await ct.executarAcao(u.pres, pat, "aprovar");
    expect(await titulosDo(pat)).toHaveLength(0); // aprovado ainda não gera nada
    // Executivo não vê patrocínio; financeiro vê.
    expect(await ct.obterContrato(u.exec, pat)).toBeNull();
    expect((await ct.obterContrato(u.fin, pat))?.numero).toBeTruthy();
  });

  it("assinatura ativa o patrocínio; repetir a ativação não duplica parcelas", async () => {
    const chave = randomUUID();
    const r = await ct.executarAcao(u.jur, pat, "assinar", { data_assinatura: "2026-01-05", chave });
    expect(r.ativacao).toMatchObject({ situacao: "ativado", titulo: expect.stringMatching(/^CR-/), parcelas_criadas: 12 });
    expect(await ct.executarAcao(u.jur, pat, "assinar", { data_assinatura: "2026-01-05", chave })).toEqual({ repetido: true, ativacao: null });
    const [t] = await titulosDo(pat);
    expect(t.valor).toBe("12000.00");
    for (let i = 0; i < 3; i++) {
      const again = await ct.ativarContrato(u.fin, pat);
      expect(again).toMatchObject({ situacao: "ativado", titulo: t.numero, parcelas_criadas: 0, reaproveitadas: 12 });
    }
    expect(await titulosDo(pat)).toHaveLength(1);
    expect(await parcelasDo(t.id)).toHaveLength(12);
    await expect(ct.ativarContrato(u.jur, pat)).rejects.toThrow(/financeiro/);
    const k = (await ct.obterContrato(u.fin, pat))!;
    expect(k.historico.filter((h) => h.acao === "reprocessar_ativacao")).toHaveLength(3);
  });

  it("locação ativa só com a vigência iniciada", async () => {
    const futura = (await ct.criarContrato(u.jur, base(tipoLoc, locatario, "Locatário", { vigencia_inicio: "2099-01-01", vigencia_fim: "2099-12-31", primeiro_vencimento: "2099-01-10" }))).id;
    for (const [quem, a] of [[u.jur, "enviar_revisao"], [u.jur, "revisar"], [u.pres, "aprovar"]] as const) await ct.executarAcao(quem, futura, a);
    const r = await ct.executarAcao(u.jur, futura, "assinar", { data_assinatura: "2026-12-01" });
    expect(r.ativacao).toMatchObject({ situacao: "nao_ativado", motivo: expect.stringMatching(/início da vigência/) });
    await expect(ct.ativarContrato(u.fin, futura)).rejects.toThrow(/início da vigência/);
    expect(await titulosDo(futura)).toHaveLength(0);
    // A locação do primeiro teste (vigência em 2026) ativa assim que for assinada.
    for (const [quem, a] of [[u.jur, "enviar_revisao"], [u.jur, "revisar"], [u.pres, "aprovar"]] as const) await ct.executarAcao(quem, loc, a);
    const r2 = await ct.executarAcao(u.jur, loc, "assinar", { data_assinatura: "2025-12-20" });
    expect(r2.ativacao).toMatchObject({ situacao: "ativado", parcelas_criadas: 12 });
    const proc = await ct.processarAtivacoes(u.fin);
    expect(proc.find((x) => x.id === futura)?.situacao).toBe("nao_ativado");
    expect(await titulosDo(loc)).toHaveLength(1);
  });

  it("aditivo preserva as parcelas pagas e troca as futuras em aberto; reprocessar não reaplica", async () => {
    const [t] = await titulosDo(pat);
    const p1 = (await db.one<{ id: string }>("SELECT id FROM fin_parcelas WHERE titulo_id = $1 AND numero = 1", [t.id]))!.id;
    const p2 = (await db.one<{ id: string }>("SELECT id FROM fin_parcelas WHERE titulo_id = $1 AND numero = 2", [t.id]))!.id;
    await fin.baixarParcela(u.fin, fin.NovaBaixa.parse({ parcela_id: p1, data_baixa: "2026-01-10", valor: 1000, chave_envio: randomUUID() }));
    await fin.baixarParcela(u.fin, fin.NovaBaixa.parse({ parcela_id: p2, data_baixa: "2026-02-10", valor: 400, chave_envio: randomUUID() })); // parcial
    // Aditivo a partir de 01/02: o restante passa a ser R$ 13.200 em 11 parcelas de 1.200 (março a janeiro), vigência até 31/01/2027.
    const ad = (await ct.criarContrato(u.com, base(tipoPat, patrocinador, "Patrocinador", {
      especie: "aditivo", contrato_pai_id: pat, objeto: "Inclusão das placas de LED no estádio e prorrogação até janeiro de 2027", data_efeito: "2026-02-01",
      vigencia_inicio: "2026-02-01", vigencia_fim: "2027-01-31", valor_total: 13200, parcelas_qtd: 11, primeiro_vencimento: "2026-03-10",
    }))).id;
    const a = (await ct.obterContrato(u.com, ad))!;
    expect(a.numero).toBe(`${(await ct.obterContrato(u.com, pat))!.numero}-A1`);
    expect((await textoDaVersao(ad, 1)).blocos.map((b) => b.texto).join("\n")).toMatch(/TERMO ADITIVO[\s\S]*vinculado ao contrato inicial CT-/);
    expect(await parcelasDo(t.id)).toHaveLength(12); // gerar a minuta do aditivo não mexe nas parcelas
    for (const [quem, x] of [[u.com, "enviar_revisao"], [u.jur, "revisar"], [u.pres, "aprovar"]] as const) await ct.executarAcao(quem, ad, x);
    await ct.executarAcao(u.jur, ad, "assinar", { data_assinatura: "2026-01-30" });
    const ps = await parcelasDo(t.id);
    // Ficam: 1 (paga) e 2 (parcial). Saem as 10 em aberto a partir de 01/02. Entram 11 do aditivo.
    expect(ps.filter((p) => p.origem !== null && !p.origem.endsWith("-A1")).map((p) => p.numero)).toEqual([1, 2]);
    expect(ps.filter((p) => p.origem?.endsWith("-A1"))).toHaveLength(11);
    expect(ps).toHaveLength(13);
    expect((await titulosDo(pat))[0].valor).toBe(String((2000 + 13200).toFixed(2)));
    expect((await ct.obterContrato(u.fin, pat))!.vigencia_fim).toBe("2027-01-31");
    await ct.ativarContrato(u.fin, pat);
    expect(await parcelasDo(t.id)).toHaveLength(13);
    expect((await ct.obterContrato(u.fin, ad))!.ativacao_situacao).toBe("ativado");
  });

  it("distrato tira as parcelas em aberto a partir da data de efeito e marca o contrato", async () => {
    const [t] = await titulosDo(loc);
    const d = (await ct.criarContrato(u.jur, base(tipoLoc, locatario, "Locatário", {
      especie: "distrato", contrato_pai_id: loc, objeto: "Distrato amigável da locação da sala 2", data_efeito: "2026-07-01",
      vigencia_inicio: "2026-07-01", vigencia_fim: null, valor_total: 0, parcelas_qtd: null, primeiro_vencimento: null,
    }))).id;
    await expect(ct.criarContrato(u.jur, base(tipoLoc, locatario, "Locatário", { especie: "distrato", contrato_pai_id: loc, data_efeito: "2026-08-01", valor_total: 0, parcelas_qtd: null, primeiro_vencimento: null })))
      .rejects.toThrow(/Já existe o distrato/);
    for (const [quem, x] of [[u.jur, "enviar_revisao"], [u.jur, "revisar"], [u.pres, "aprovar"]] as const) await ct.executarAcao(quem, d, x);
    await ct.executarAcao(u.jur, d, "assinar", { data_assinatura: "2026-06-20" });
    const ps = await parcelasDo(t.id);
    expect(ps.map((p) => p.vencimento)).toEqual(["2026-01-10", "2026-02-10", "2026-03-10", "2026-04-10", "2026-05-10", "2026-06-10"]);
    expect((await titulosDo(loc))[0].valor).toBe("6000.00");
    const k = (await ct.obterContrato(u.jur, loc))!;
    expect([k.status, k.vigencia_fim]).toEqual(["distratado", "2026-07-01"]);
    expect(k.filhos.map((f) => f.especie)).toEqual(["distrato"]);
  });

  it("modelo de Word do jurídico substitui o de demonstração; modelo com campo errado é recusado", async () => {
    const mk = async (texto: string) => Buffer.from(await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun(texto)] })] }] })));
    const exemplo = await db.transaction((c) => ct.dadosDoModelo(c, pat, 1));
    const arq = (b: Buffer, nome: string) => new File([new Uint8Array(b)], nome, { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    await expect(ct.enviarModelo(u.jur, tipoPat, arq(await mk("Contrato {numero} {#partes}{nome}"), "ruim.docx"), (b) => docs.validarModelo(b, exemplo))).rejects.toThrow(/campos com erro/);
    await expect(ct.enviarModelo(u.com, tipoPat, arq(await mk("{numero}"), "x.docx"), (b) => docs.validarModelo(b, exemplo))).rejects.toThrow(/jurídico/);
    const r = await ct.enviarModelo(u.jur, tipoPat, arq(await mk("CONTRATO OFICIAL {numero} v{versao} entre {clube_nome} e {parte_nome}: {objeto}"), "patrocinio-oficial.docx"), (b) => docs.validarModelo(b, exemplo));
    expect(r.campos).toEqual(expect.arrayContaining(["numero", "parte_nome", "objeto"]));
    const novo = (await ct.criarContrato(u.com, base(tipoPat, patrocinador, "Patrocinador", { objeto: "Placas de campo 2027" }))).id;
    const k = (await ct.obterContrato(u.com, novo))!;
    expect(k.versoes[0].modelo_origem).toBe("juridico");
    expect((await textoDaVersao(novo, 1)).blocos.map((b) => b.texto).join("")).toBe(`CONTRATO OFICIAL ${k.numero} v1 entre Clube Recreativo e Atlético Catalano e Supermercado Bom Preço Ltda ${suf}: Placas de campo 2027`);
    await db.query("UPDATE jur_modelos SET ativo = false WHERE origem = 'juridico'");
  });
});
