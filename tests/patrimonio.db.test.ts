import {delegadoTeste} from "./compra-fixture";
import {pagarTeste} from "./tesouraria-fixture"
import * as fix from "./compra-fixture"
/**
 * Etapa 7 com banco real (TEST_DATABASE_URL): CRAC Propriedades. Locação a receber (clube locador) e a pagar
 * (clube locatário) ligadas ao contrato do Jurídico e ao título do Financeiro, manutenção vinculada a uma
 * compra com custo efetivo pela origem financeira, alerta de vencimento de documento, bens e permissões.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type Perfil = "presidencia" | "administrativo" | "juridico" | "financeiro" | "executivo" | "compras" | "comercial";
type U = { id: string; email: string; nome: string; perfil: Perfil; trocar_senha: boolean };
const dia = (n: number) => new Date(Date.now() - 3 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);

describe.skipIf(!URL)("CRAC Propriedades no banco", () => {
  let db: typeof import("@/server/db");
  let im: typeof import("@/server/patrimonio/imoveis");
  let bn: typeof import("@/server/patrimonio/bens");
  let mn: typeof import("@/server/patrimonio/manutencoes");
  let ct: typeof import("@/server/juridico/contratos");
  let rq: typeof import("@/server/compras/requisicoes");
  let pd: typeof import("@/server/compras/pedidos");
  let rc: typeof import("@/server/compras/recebimentos");
  let fin: typeof import("@/server/finance/titulos");
  const u: Record<string, U> = {};
  let ent: string, cc: string, receita: string, despesa: string, proprietario: string, inquilino: string, fornecedor: string, suf: string;
  let estadio: string, loja: string, casaAtletas: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    im = await import("@/server/patrimonio/imoveis");
    bn = await import("@/server/patrimonio/bens");
    mn = await import("@/server/patrimonio/manutencoes");
    ct = await import("@/server/juridico/contratos");
    rq = await import("@/server/compras/requisicoes");
    pd = await import("@/server/compras/pedidos");
    rc = await import("@/server/compras/recebimentos");
    fin = await import("@/server/finance/titulos");
    suf = randomUUID().slice(0, 6);
    ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    const mk = async (perfil: Perfil, nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id",
        [`${nome.toLowerCase().replace(/ /g, "-")}-${suf}@t.local`, nome, perfil]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.adm = await mk("administrativo", "Gestor de patrimônio");
    u.jur = await mk("juridico", "Advogada");
    u.pres = await mk("presidencia", "Presidente");
    u.fin = await mk("financeiro", "Financeiro");
    u.delegado = await delegadoTeste(await mk("administrativo", "Delegado de compras"));
    u.comp = await mk("compras", "Comprador");
    u.com = await mk("comercial", "Comercial");
    cc = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'FUT'"))!.id;
    receita = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'receita') RETURNING id", [`Aluguéis recebidos ${suf}`]))!.id;
    despesa = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'despesa') RETURNING id", [`Aluguéis e manutenção ${suf}`]))!.id;
    const cnpj = () => String(Math.floor(Math.random() * 1e14)).padStart(14, "0");
    const parc = async (nome: string, papeis: string) =>
      (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, documento, papeis, cidade, uf) VALUES ('PJ',$1,$2,$3,'Catalão','GO') RETURNING id", [`${nome} ${suf}`, cnpj(), papeis]))!.id;
    proprietario = await parc("Imobiliária Serra Dourada Ltda", "{outro}");
    inquilino = await parc("Lanchonete do Torcedor Ltda", "{cliente,locatario}");
    fornecedor = await parc("Hidráulica Catalão Ltda", "{fornecedor}");
    await db.query("UPDATE pat_parametros SET organizacao = 'a_confirmar', entidade_id = $1, dias_alerta_documento = 60, dias_alerta_locacao = 90 WHERE id", [ent]);
    await db.query("UPDATE cmp_parametros SET cotacoes_minimas = 3, cotacao_a_partir_de = 100000, pedido_direto_permitido = true, pedido_direto_limite = 2000, natureza_padrao_id = $1 WHERE id", [despesa]);
  });
  afterAll(async () => { await db?.encerrarPool(); });

  const imovel = (extra: object) => im.ImovelEntrada.parse({
    entidade_id: ent, categoria: "estadio", tipo_vinculo: "proprio", cidade: "Catalão", uf: "go", cep: "75700-000", chave_envio: randomUUID(), ...extra,
  });
  const minuta = (tipo: string, imovelId: string, parte: string, papel: string, extra: object = {}) => ct.ContratoEntrada.parse({
    tipo_id: tipo, entidade_id: ent, imovel_id: imovelId, partes: [{ parceiro_id: parte, papel, representante: null }],
    objeto: "Locação de espaço do teste", vigencia_inicio: dia(-5), vigencia_fim: dia(45), valor_total: 6000, parcelas_qtd: 3, primeiro_vencimento: dia(10),
    intervalo_meses: 1, natureza_id: tipo === "pagar" ? despesa : receita, centro_custo_id: cc, chave_envio: randomUUID(), ...extra,
  });
  const fluxoAteAssinatura = async (id: string) => {
    await ct.executarAcao(u.adm, id, "enviar_revisao");
    await ct.executarAcao(u.jur, id, "revisar");
    await ct.executarAcao(u.pres, id, "aprovar");
    return ct.executarAcao(u.jur, id, "assinar", { data_assinatura: dia(-1), chave: randomUUID() });
  };
  const tipoId = async (codigo: string) => (await db.one<{ id: string }>("SELECT id FROM jur_tipos WHERE codigo = $1", [codigo]))!.id;

  it("cadastro de imóvel e espaço: código, vínculo de terceiro exige proprietário, mesma chave não duplica", async () => {
    const d = imovel({ nome: `Estádio Municipal ${suf}`, matricula: "12.345" });
    estadio = await im.criarImovel(u.adm, d);
    expect(await im.criarImovel(u.adm, d)).toBe(estadio);
    const e = (await im.obterImovel(u.adm, estadio))!;
    expect(e).toMatchObject({ codigo: expect.stringMatching(/^IM-\d{4}$/), uf: "GO", cep: "75700000", tipo_vinculo: "proprio", responsavel: "Gestor de patrimônio" });
    loja = await im.criarImovel(u.adm, imovel({ nome: "Loja 1 da arquibancada", categoria: "loja", imovel_pai_id: estadio }));
    await expect(im.criarImovel(u.adm, imovel({ nome: "Casa dos atletas", categoria: "alojamento", tipo_vinculo: "locado_de_terceiro" }))).rejects.toThrow(/proprietário/);
    casaAtletas = await im.criarImovel(u.adm, imovel({ nome: `Casa dos atletas ${suf}`, categoria: "alojamento", tipo_vinculo: "locado_de_terceiro", proprietario_id: proprietario }));
    // Espaço dentro de espaço não.
    await expect(im.criarImovel(u.adm, imovel({ nome: "Sub-loja", imovel_pai_id: loja }))).rejects.toThrow(/dentro de um imóvel/);
    // Financeiro consulta, mas não cadastra; comercial nem vê.
    await expect(im.criarImovel(u.fin, imovel({ nome: "Sala do financeiro" }))).rejects.toThrow(/perfil/);
    expect(await im.listarImoveis(u.com)).toEqual([]);
    expect((await im.listarImoveis(u.fin, { q: suf })).map((x) => x.id)).toContain(estadio);
  });

  let locReceber: string, locPagar: string;

  it("locação a receber: minuta pelo imóvel (clube locador) vira título a receber no mesmo contrato", async () => {
    const antes = Number((await db.one<{ n: string }>("SELECT COUNT(*) n FROM fin_titulos"))!.n);
    const k = await ct.criarContrato(u.adm, minuta(await tipoId("locacao"), loja, inquilino, "Locatário"));
    locReceber = k.id;
    const l = (await im.listarLocacoes(u.adm, { imovel: estadio })).find((x) => x.contrato_id === k.id)!;
    expect(l).toMatchObject({ papel: "locador", imovel_id: loja, status: "rascunho", titulo: null });
    // Gerar a minuta não mexe no financeiro.
    expect(Number((await db.one<{ n: string }>("SELECT COUNT(*) n FROM fin_titulos"))!.n)).toBe(antes);
    const r = await fluxoAteAssinatura(k.id);
    expect(r.ativacao).toMatchObject({ situacao: "ativado", parcelas_criadas: 3 });
    const depois = (await im.listarLocacoes(u.fin, { imovel: loja }))[0];
    expect(depois).toMatchObject({ papel: "locador", titulo_tipo: "receber", em_aberto: 6000, liquidado: 0, situacao: "vigente", alerta: "vence_em_breve" });
    const t = (await db.one<{ tipo: string; origem_tipo: string; parceiro_id: string }>("SELECT tipo, origem_tipo, parceiro_id FROM fin_titulos WHERE origem_id = $1", [k.id]))!;
    expect(t).toEqual({ tipo: "receber", origem_tipo: "contrato", parceiro_id: inquilino });
  });

  it("locação a pagar: clube locatário do imóvel de terceiro vira título a pagar ao proprietário", async () => {
    const k = await ct.criarContrato(u.adm, minuta(await tipoId("locacao_locatario"), casaAtletas, proprietario, "Locador", { natureza_id: despesa, valor_total: 4500 }));
    locPagar = k.id;
    await fluxoAteAssinatura(k.id);
    const l = (await im.listarLocacoes(u.adm, { imovel: casaAtletas }))[0];
    expect(l).toMatchObject({ papel: "locatario", titulo_tipo: "pagar", em_aberto: 4500, parte: expect.stringContaining("Imobiliária Serra Dourada") });
    const t = (await db.one<{ tipo: string; parceiro_id: string }>("SELECT tipo, parceiro_id FROM fin_titulos WHERE origem_id = $1", [k.id]))!;
    expect(t).toEqual({ tipo: "pagar", parceiro_id: proprietario });
    // Painel: a receber e a pagar separados pela direção.
    const p = await im.painelPropriedades(u.adm);
    expect(p.kpi.a_receber).toBeGreaterThanOrEqual(6000);
    expect(p.kpi.a_pagar).toBeGreaterThanOrEqual(4500);
    expect(p.locacoes.map((x) => x.contrato_id)).toEqual(expect.arrayContaining([locReceber, locPagar]));
  });

  it("locação só com contrato de locação, da entidade configurada e um imóvel por contrato", async () => {
    // Entidade diferente da configurada para a CRAC Propriedades.
    const outra = (await db.one<{ id: string }>("INSERT INTO entidades (nome, nome_curto, tipo) VALUES ($1, $2, 'outra') RETURNING id", [`Entidade teste ${suf}`, `ET${suf}`]))!.id;
    await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [u.adm.id, outra]);
    await expect(ct.criarContrato(u.adm, minuta(await tipoId("locacao"), loja, inquilino, "Locatário", { entidade_id: outra }))).rejects.toThrow(/entidade configurada/);
    // Patrocínio não vira locação.
    const pat = await ct.criarContrato(u.pres, ct.ContratoEntrada.parse({ ...minuta(await tipoId("patrocinio"), loja, inquilino, "Patrocinador"), imovel_id: null }));
    await expect(im.vincularLocacao(u.adm, loja, pat.id)).rejects.toThrow(/Só contratos de locação/);
    // O mesmo contrato não vai para outro imóvel; no mesmo, reenviar não duplica.
    await expect(im.vincularLocacao(u.adm, estadio, locReceber)).rejects.toThrow(/outro imóvel/);
    expect(await im.vincularLocacao(u.adm, loja, locReceber)).toEqual({ repetido: true });
    await expect(im.vincularLocacao(u.jur, loja, locReceber)).rejects.toThrow(/perfil/);
  });

  let bem: string, om: string, req: string, pedido: string, pedidoItem: string;

  it("bem móvel no espaço do imóvel, transferência com histórico e plaqueta única", async () => {
    const d = bn.BemEntrada.parse({ entidade_id: ent, descricao: "Freezer horizontal 400 L", categoria: "cozinha", plaqueta: `pat-${suf}`, imovel_id: loja, valor_aquisicao: 3200, chave_envio: randomUUID() });
    bem = await bn.criarBem(u.adm, d);
    expect(await bn.criarBem(u.adm, d)).toBe(bem);
    await expect(bn.criarBem(u.adm, { ...d, chave_envio: randomUUID() })).rejects.toThrow(/plaqueta/);
    expect((await im.obterImovel(u.adm, estadio))!.bens.map((b) => b.id)).toContain(bem);
    const chave = randomUUID();
    await bn.transferirBem(u.adm, bem, estadio, "Levado para a cozinha do estádio", chave);
    await bn.transferirBem(u.adm, bem, estadio, "Levado para a cozinha do estádio", chave);
    const b = (await bn.obterBem(u.adm, bem))!;
    expect(b.imovel_id).toBe(estadio);
    expect(b.movimentos).toHaveLength(2);
  });

  it("manutenção vinculada a compra: requisição pela ordem, pedido, recebimento com nota e custo efetivo pela origem financeira", async () => {
    om = await mn.criarManutencao(u.adm, mn.ManutencaoEntrada.parse({
      imovel_id: estadio, bem_id: bem, titulo: "Freezer não gela", tipo: "corretiva", prioridade: "alta", responsavel_id: u.adm.id, prazo: dia(7), custo_previsto: "1000", chave_envio: randomUUID(),
    }));
    expect((await bn.obterBem(u.adm, bem))!.situacao).toBe("em_manutencao");
    // Requisição criada a partir da ordem: nasce vinculada e a ordem passa a aguardar compra.
    req = await rq.criarRequisicao(u.adm, {
      entidade_id: ent, area_id: cc, data_necessidade: dia(5), prioridade: "alta", justificativa: "Manutenção do freezer", chave_envio: randomUUID(),
      itens: [{ item_id: null, descricao: "Troca do compressor (serviço)", unidade: "sv", quantidade: 4, valor_unitario_estimado: 250, centro_custo_id: cc,
        justificativa: null, data_necessidade: null, usar_estoque: false, local_atendimento_id: null }],
    }, true, om);
    await rq.aprovarRequisicao(u.delegado, req, null);
    let m = (await mn.obterManutencao(u.adm, om))!;
    expect(m.situacao).toBe("aguardando_compra");
    expect(m.requisicoes.map((r) => r.id)).toEqual([req]);
    // A mesma requisição não vai para outra ordem.
    const om2 = await mn.criarManutencao(u.adm, mn.ManutencaoEntrada.parse({ imovel_id: loja, titulo: "Pintura da loja", responsavel_id: u.adm.id, prazo: dia(30), chave_envio: randomUUID() }));
    await expect(mn.vincularRequisicao(u.adm, om2, req)).rejects.toThrow(/outra ordem/);

    const ri = (await db.one<{ id: string }>("SELECT id FROM cmp_requisicao_itens WHERE requisicao_id = $1", [req]))!.id;
    pedido = await fix.minuta(u.comp,u.delegado,pd.PedidoEntrada.parse({
      entidade_id: ent, fornecedor_id: fornecedor, condicao_pagamento: "30 dias", frete: 0, desconto_geral: 0, natureza: "servico", cotacoes: [], chave_envio: randomUUID(),
      itens: [{ requisicao_item_id: ri, descricao: "Troca do compressor", unidade: "sv", quantidade: 4, valor_unitario: 300, desconto: 0, rateio: [{ centro_custo_id: cc, percentual: 100 }] }],
    }));
    await pd.aprovarPedido(u.delegado, pedido, null, randomUUID());
    await fix.enviar(pedido,u.comp);
    pedidoItem = (await db.one<{ id: string }>("SELECT id FROM cmp_pedido_itens WHERE pedido_id = $1", [pedido]))!.id;
    m = (await mn.obterManutencao(u.adm, om))!;
    expect(m.custo).toMatchObject({ previsto: 1000, comprometido: 1200, efetivo: 0, pago: 0 });

    // Aceite parcial (1 de 4) com a nota: o efetivo vem do recebido, não do pedido.
    const NF = String(200000 + Math.floor(Math.random() * 700000));
    const r1 = await rc.registrarRecebimento(u.comp, rc.RecebimentoEntrada.parse({
      pedido_id: pedido, data_recebimento: dia(0), chave_envio: randomUUID(), documento: { tipo: "nfse",municipio:"Catalão", numero: NF, data_emissao: dia(0), valor_total: 1200 },
      itens: [{ pedido_item_id: pedidoItem, quantidade: 1 }], parcelas: [{ vencimento: dia(30), valor: 1200 }],
    }));
    expect(r1.titulo_situacao).toBe("pendente");
    m = (await mn.obterManutencao(u.adm, om))!;
    expect(m.custo).toMatchObject({ comprometido: 1200, efetivo: 300, pago: 0, sem_titulo: 300 });
    expect(m.origem[0]).toMatchObject({ pedido: expect.stringMatching(/^PC-/), recebimento: r1.numero, documento: `NFSE ${NF}`, titulo: r1.titulo });
    // Com compra em andamento a ordem não é cancelada.
    await expect(mn.mudarSituacao(u.adm, om, "cancelada", { motivo: "Freezer será trocado" })).rejects.toThrow(/compra em andamento/);

    // Resto do serviço aceito; financeiro paga metade do título.
    await rc.registrarRecebimento(u.comp, rc.RecebimentoEntrada.parse({
      pedido_id: pedido, data_recebimento: dia(0), chave_envio: randomUUID(), documento: { tipo: "nfse",municipio:"Catalão", numero: NF, data_emissao: dia(0), valor_total: 1200 },
      itens: [{ pedido_item_id: pedidoItem, quantidade: 3 }],
    }));
    const tituloId=await fix.revisar(r1.id,u.fin);const parcela=(await db.one("SELECT id FROM fin_parcelas WHERE titulo_id=$1",[tituloId]))!.id;
    await pagarTeste(u.fin, fin.NovaBaixa.parse({ ...await fix.prova(tituloId,u.fin),parcela_id: parcela, data_baixa: dia(0), valor: 600, chave_envio: randomUUID() }));
    m = (await mn.obterManutencao(u.adm, om))!;
    expect(m.custo).toMatchObject({ previsto: 1000, comprometido: 1200, efetivo: 1200, pago: 600, desvio: 200, desvio_pct: 20 });
    // Requisição com pedido não é desvinculada (o custo é desta ordem).
    await expect(mn.desvincularRequisicao(u.adm, om, req)).rejects.toThrow(/já tem pedido/);
  });

  it("conclusão da ordem: exige o que foi feito, devolve o bem ao uso e não repete a mesma confirmação", async () => {
    await expect(mn.mudarSituacao(u.adm, om, "concluida", {})).rejects.toThrow(/Descreva/);
    // Outro perfil sem a ação e que não é o responsável não conduz.
    await expect(mn.mudarSituacao(u.fin, om, "em_andamento", {})).rejects.toThrow(/responsável/);
    const chave = randomUUID();
    expect(await mn.mudarSituacao(u.adm, om, "concluida", { solucao: "Compressor trocado e gás recarregado", chave })).toEqual({ repetido: false });
    expect(await mn.mudarSituacao(u.adm, om, "concluida", { solucao: "Compressor trocado e gás recarregado", chave })).toEqual({ repetido: true });
    const m = (await mn.obterManutencao(u.adm, om))!;
    expect(m).toMatchObject({ situacao: "concluida", concluida_em: expect.any(String), solucao: "Compressor trocado e gás recarregado" });
    expect((await bn.obterBem(u.adm, bem))!.situacao).toBe("em_uso");
    expect(m.historico.filter((h) => h.acao === "situacao")).toHaveLength(2);
  });

  it("alerta de vencimento de documento: aparece no painel e nas pendências; renovado, para de alertar", async () => {
    const reg = (extra: object) => im.registrarDocumento(u.adm, im.DocumentoEntrada.parse({ imovel_id: estadio, chave_envio: randomUUID(), ...extra }), null);
    const avcb = await reg({ tipo: "avcb", numero: `AVCB-${suf}`, emissao: dia(-350), validade: dia(15) });
    await reg({ tipo: "alvara", numero: `ALV-${suf}`, emissao: dia(-400), validade: dia(-3) });
    await reg({ tipo: "escritura", numero: `ESC-${suf}` });
    await expect(reg({ tipo: "iptu", emissao: dia(0), validade: dia(-1) })).rejects.toThrow(/anterior à emissão/);
    const meus = () => im.listarDocumentos(u.adm, { imovel: estadio });
    const docs = await meus();
    expect(docs.find((d) => d.id === avcb)).toMatchObject({ situacao: "vence_em_breve", dias: 15 });
    expect(docs.find((d) => d.numero === `ALV-${suf}`)).toMatchObject({ situacao: "vencido", dias: -3 });
    expect(docs.find((d) => d.numero === `ESC-${suf}`)?.situacao).toBe("sem_validade");
    const p = await im.painelPropriedades(u.adm);
    expect(p.documentos.map((d) => d.id)).toContain(avcb);
    expect(p.kpi.docs_vencendo).toBeGreaterThanOrEqual(1);
    expect(p.kpi.docs_vencidos).toBeGreaterThanOrEqual(1);
    const pend = (await im.pendenciasPatrimonio(u.adm))!;
    expect(pend.docs_vencendo).toBeGreaterThanOrEqual(1);
    expect(pend.locacoes_vencendo).toBeGreaterThanOrEqual(2);
    // Renovação: o AVCB novo substitui o antigo, que sai do alerta; renovar duas vezes o mesmo não.
    await reg({ tipo: "avcb", numero: `AVCB2-${suf}`, emissao: dia(0), validade: dia(730), substitui_id: avcb });
    await expect(reg({ tipo: "avcb", numero: `AVCB3-${suf}`, validade: dia(730), substitui_id: avcb })).rejects.toThrow(/já foi renovado/);
    const depois = await meus();
    expect(depois.find((d) => d.id === avcb)?.situacao).toBe("substituido");
    expect(depois.find((d) => d.numero === `AVCB2-${suf}`)?.situacao).toBe("valido");
    expect((await im.painelPropriedades(u.adm)).documentos.map((d) => d.id)).not.toContain(avcb);
  });

  it("organização: entidade própria só com entidade de propriedades com CNPJ; decisão fecha a pendência", async () => {
    await expect(im.salvarParametros(u.adm, { organizacao: "operacao_interna", entidade_id: ent, dias_alerta_documento: 60, dias_alerta_locacao: 90 })).rejects.toThrow(/presidência/);
    await expect(im.salvarParametros(u.pres, { organizacao: "entidade_propria", entidade_id: ent, dias_alerta_documento: 60, dias_alerta_locacao: 90 })).rejects.toThrow(/tipo Propriedades/);
    // Mantém "a confirmar" (a decisão real é do clube): salvar não fecha a pendência.
    await im.salvarParametros(u.pres, { organizacao: "a_confirmar", entidade_id: ent, dias_alerta_documento: 45, dias_alerta_locacao: 90 });
    expect(await db.one("SELECT resolvida_em FROM pendencias_configuracao WHERE chave = 'entidade_crac_propriedades'")).toEqual({ resolvida_em: null });
    await im.salvarParametros(u.pres, { organizacao: "a_confirmar", entidade_id: ent, dias_alerta_documento: 60, dias_alerta_locacao: 90 });
  });
});
