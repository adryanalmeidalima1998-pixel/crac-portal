import {autorizarTeste} from "./tesouraria-fixture"
import {hoje} from "./compra-fixture"
import {pagarTeste} from "./tesouraria-fixture"
/**
 * Teste com banco real (Postgres local de teste). Roda só com TEST_DATABASE_URL apontando para
 * um banco descartável com as migrations aplicadas. Nunca aponte para produção.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type Mod = typeof import("@/server/finance/titulos");
type U = { id: string; email: string; nome: string; perfil: "admin" | "presidencia" | "financeiro" | "saude"; trocar_senha: boolean };

describe.skipIf(!URL)("títulos no banco", () => {
  let fin: Mod;
  let db: typeof import("@/server/db");
  const u: Record<string, U> = {};
  let entCrac: string, entOutra: string, parceiro: string, natureza: string, centro: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    fin = await import("@/server/finance/titulos");
    const sufixo = randomUUID().slice(0, 8);
    const mk = async (perfil: U["perfil"], nome: string) => {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1, $2, 'x', $3, false) RETURNING id",
        [`${nome}-${sufixo}@teste.local`, nome, perfil]);
      return { id: r!.id, email: "", nome, perfil, trocar_senha: false } as U;
    };
    u.fin = await mk("financeiro", "fin");
    u.fin2 = await mk("financeiro", "fin2"); // outro financeiro, sem acesso à entidade do título
    u.pres = await mk("presidencia", "pres");
    u.saude = await mk("saude", "saude");
    entCrac = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    entOutra = (await db.one<{ id: string }>("INSERT INTO entidades (nome, nome_curto, tipo) VALUES ($1, $2, 'outra') RETURNING id", [`Entidade teste ${sufixo}`, `T${sufixo}`]))!.id;
    for (const k of ["fin", "pres"]) await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [u[k].id, entCrac]);
    await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [u.fin2.id, entOutra]);
    parceiro = (await db.one<{ id: string }>("INSERT INTO parceiros (tipo_pessoa, nome, papeis) VALUES ('PJ', $1, '{fornecedor}') RETURNING id", [`Fornecedor ${sufixo}`]))!.id;
    natureza = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'despesa') RETURNING id", [`Material esportivo ${sufixo}`]))!.id;
    centro = (await db.one<{ id: string }>("SELECT id FROM centros_custo WHERE codigo = 'FUT'"))!.id;
  });
  afterAll(async () => { await db?.encerrarPool(); });

  it("bloqueia sem decisão, compara dados e serializa duas baixas concorrentes",async()=>{
    const t=await fin.criarTitulo(u.fin,novo())
    const p=(await fin.obterTitulo(u.fin,t.id))!.lista_parcelas[0].id
    const d=fin.NovaBaixa.parse({parcela_id:p,data_baixa:hoje(),valor:100,forma:"pix",chave_envio:randomUUID()})
    await expect(fin.baixarParcela(u.fin,d)).rejects.toThrow(/autorização/)
    const a=await autorizarTeste(u.fin,d)
    expect((await fin.obterTitulo(u.fin,t.id))!.baixado).toBe(0)
    await expect(fin.baixarParcela(u.fin,{...a,valor:99})).rejects.toThrow(/aprovado/)
    await expect(fin.baixarParcela(u.fin,{...a,favorecido:"0"})).rejects.toThrow(/divergentes/)
    const resultado=await Promise.allSettled([fin.baixarParcela(u.fin,a),fin.baixarParcela(u.fin,{...a,chave_envio:randomUUID()})])
    expect(resultado.filter(r=>r.status==="fulfilled")).toHaveLength(1)
    expect((await fin.obterTitulo(u.fin,t.id))!.baixado).toBe(100)
  })
  const novo = (extra: Partial<Parameters<Mod["criarTitulo"]>[1]> = {}) => ({
    tipo: "pagar" as const, entidade_id: entCrac, parceiro_id: parceiro, natureza_id: natureza, centro_custo_id: centro,
    descricao: "Bolas e coletes", documento: "NF 123", competencia: "2027-01-01", temporada: "2027", valor_total: 1000,
    parcelas: [{ vencimento: "2020-01-10", valor: 600 }, { vencimento: "2099-02-10", valor: 400 }],
    origem_tipo: "manual" as const, origem_id: null, origem_descricao: "Teste automatizado", observacoes: null, chave_envio: randomUUID(), ...extra,
  });

  it("valida a conta em três estados: antes da baixa, baixa parcial e quitação", async () => {
    const t = await fin.criarTitulo(u.fin, novo());
    expect(t.numero).toMatch(/^CP-2027-\d{4}$/);

    // 1) Antes da baixa: a 1ª parcela venceu em 2020, então o título está vencido e sem nada pago.
    let d = (await fin.obterTitulo(u.fin, t.id))!;
    expect(d.situacao).toBe("vencido");
    expect(d.baixado).toBe(0);
    expect(d.saldo).toBe(1000);
    expect(d.lista_parcelas.map((p) => p.situacao)).toEqual(["vencido", "aberto"]);

    // 2) Baixa parcial de 250 na 1ª parcela: pago parcialmente, ainda em atraso.
    const p1 = d.lista_parcelas[0].id;
    const chave = randomUUID();
    await pagarTeste(u.fin, { parcela_id: p1, data_baixa: "2027-01-15", valor: 250, juros: 5, multa: 0, desconto: 0, conta_id: null, forma: "pix", observacao: null, chave_envio: chave });
    // Reenvio do mesmo formulário (mesma chave) não duplica.
    const rep = await pagarTeste(u.fin, { parcela_id: p1, data_baixa: "2027-01-15", valor: 250, juros: 5, multa: 0, desconto: 0, conta_id: null, forma: "pix", observacao: null, chave_envio: chave });
    expect(rep.repetido).toBe(true);
    d = (await fin.obterTitulo(u.fin, t.id))!;
    expect(d.situacao).toBe("parcial");
    expect(d.vencida).toBe(true);
    expect(d.baixado).toBe(250);
    expect(d.saldo).toBe(750);
    expect(d.baixas).toHaveLength(1);
    // O caixa recebe o lançamento realizado (principal + juros), ligado à baixa.
    const lanc = await db.one<{ valor: number; situacao: string; origem: string }>(
      "SELECT valor::float valor, situacao, origem FROM lancamentos WHERE origem_id = $1", [d.baixas[0].id]);
    expect(lanc).toEqual({ valor: 255, situacao: "realizado", origem: "baixa_titulo" });

    // Não deixa pagar mais que o saldo.
    await expect(fin.baixarParcela(u.fin, { parcela_id: p1, data_baixa: "2027-01-16", valor: 350.01, juros: 0, multa: 0, desconto: 0, conta_id: null, forma: null, observacao: null, chave_envio: randomUUID() }))
      .rejects.toThrow(/saldo/);

    // 3) Quitação das duas parcelas.
    await pagarTeste(u.fin, { parcela_id: p1, data_baixa: "2027-01-20", valor: 350, juros: 0, multa: 0, desconto: 0, conta_id: null, forma: "pix", observacao: null, chave_envio: randomUUID() });
    await pagarTeste(u.fin, { parcela_id: d.lista_parcelas[1].id, data_baixa: "2027-01-20", valor: 400, juros: 0, multa: 0, desconto: 10, conta_id: null, forma: "boleto", observacao: null, chave_envio: randomUUID() });
    d = (await fin.obterTitulo(u.fin, t.id))!;
    expect(d.situacao).toBe("quitado");
    expect(d.saldo).toBe(0);
    expect(d.lista_parcelas.every((p) => p.situacao === "quitado")).toBe(true);

    // Estorno: financeiro não pode; presidência pode, e o título volta a ter saldo.
    await expect(fin.estornarBaixa(u.fin, d.baixas[0].id, "lançado errado")).rejects.toThrow(/perfil/);
    await fin.estornarBaixa(u.pres, d.baixas[0].id, "lançado em duplicidade");
    d = (await fin.obterTitulo(u.pres, t.id))!;
    expect(d.situacao).toBe("parcial");
    expect(d.saldo).toBe(250);
    expect(d.baixas[0].estornada_em).not.toBeNull();
    const canc = await db.one<{ situacao: string }>("SELECT situacao FROM lancamentos WHERE origem_id = $1", [d.baixas[0].id]);
    expect(canc?.situacao).toBe("cancelado");
    await expect(fin.estornarBaixa(u.pres, d.baixas[0].id, "de novo por engano")).rejects.toThrow(/já foi estornada/);

    // Cancelar exige estornar tudo antes.
    await expect(fin.cancelarTitulo(u.fin, t.id, "não precisa mais")).rejects.toThrow(/Estorne/);

    // Tudo ficou na auditoria com usuário e documento.
    const aud = await db.query<{ acao: string }>("SELECT acao FROM auditoria WHERE alvo = $1 ORDER BY id", [t.numero]);
    expect(aud.map((a) => a.acao)).toEqual(["titulo.incluir", "titulo.baixar", "titulo.baixar", "titulo.baixar", "titulo.estornar"]);
  });

  it("outro perfil ou outra entidade não consulta o título pelo endereço direto", async () => {
    const t = await fin.criarTitulo(u.fin, novo());
    expect(await fin.obterTitulo(u.fin, t.id)).not.toBeNull();
    expect(await fin.obterTitulo(u.fin2, t.id)).toBeNull(); // mesmo perfil, outra entidade
    expect(await fin.obterTitulo(u.saude, t.id)).toBeNull(); // perfil sem acesso ao financeiro
    expect((await fin.listarTitulos(u.fin2, { tipo: "pagar" })).some((x) => x.id === t.id)).toBe(false);
    await expect(fin.listarTitulos(u.saude, { tipo: "pagar" })).rejects.toThrow(/perfil/);
    // Nem baixa nem cancela de fora da entidade.
    const parcela = (await fin.obterTitulo(u.fin, t.id))!.lista_parcelas[0].id;
    await expect(fin.baixarParcela(u.fin2, { parcela_id: parcela, data_baixa: "2027-01-15", valor: 10, juros: 0, multa: 0, desconto: 0, conta_id: null, forma: null, observacao: null, chave_envio: randomUUID() }))
      .rejects.toThrow(/não encontrada/);
    await expect(fin.cancelarTitulo(u.fin2, t.id, "tentativa de fora")).rejects.toThrow(/não encontrado/);
    // E não cria título em entidade fora do acesso.
    await expect(fin.criarTitulo(u.fin, novo({ entidade_id: entOutra }))).rejects.toThrow(/fora do seu acesso/);
  });

  it("valida natureza do tipo certo, soma das parcelas e reenvio do cadastro", async () => {
    const receita = (await db.one<{ id: string }>("INSERT INTO categorias (nome, tipo) VALUES ($1, 'receita') RETURNING id", [`Patrocínio ${randomUUID().slice(0, 6)}`]))!.id;
    await expect(fin.criarTitulo(u.fin, novo({ natureza_id: receita }))).rejects.toThrow(/despesa/);
    await expect(fin.criarTitulo(u.fin, novo({ parcelas: [{ vencimento: "2027-02-01", valor: 999 }] }))).rejects.toThrow(/soma/);
    const chave = randomUUID();
    const a = await fin.criarTitulo(u.fin, novo({ chave_envio: chave }));
    const b = await fin.criarTitulo(u.fin, novo({ chave_envio: chave }));
    expect(b).toEqual({ ...a, repetido: true });
    await fin.cancelarTitulo(u.fin, a.id, "lançamento de teste");
    const c = (await fin.obterTitulo(u.fin, a.id))!;
    expect(c.situacao).toBe("cancelado");
    expect(c.saldo).toBe(0);
    await expect(fin.baixarParcela(u.fin, { parcela_id: c.lista_parcelas[0].id, data_baixa: "2027-01-15", valor: 10, juros: 0, multa: 0, desconto: 0, conta_id: null, forma: null, observacao: null, chave_envio: randomUUID() }))
      .rejects.toThrow(/cancelado/);
  });
});
