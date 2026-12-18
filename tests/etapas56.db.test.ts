import {pagarTeste} from "./tesouraria-fixture"
import { it, expect, describe, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import * as f from "./compra-fixture";
import { one, query, transaction, encerrarPool } from "@/server/db";
import * as pd from "@/server/compras/pedidos";
import * as rc from "@/server/compras/recebimentos";
import { ajustar } from "@/server/compras/politica";
import { lerXML, formato } from "@/server/fiscal/arquivos";
import { conferir } from "@/server/fiscal/revisao";
import { baixarParcela, NovaBaixa } from "@/server/finance/titulos";
import { movimentos } from "@/server/finance/gerencial";
import { vencimentoDDL } from "@/lib/ddl";
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
it("DDL respeita entrega, feriado e dia útil", () => {
  expect(
    vencimentoDDL(
      { base: "apresentacao", dias: 15, uteis: true, feriados: ["2026-12-25"] },
      "2026-12-04",
      "2026-12-01",
      "2026-12-05",
    ),
  ).toBe("2026-12-28");
});
it("XML estruturado e rejeição de entidades e assinatura inválida", () => {
  const xml = lerXML(
    Buffer.from(
      "<NFe><infNFe><emit><CNPJ>11</CNPJ></emit><det><prod><xProd>Bola</xProd><qCom>2</qCom></prod></det></infNFe></NFe>",
    ),
  );
  expect(xml.itens[0].qtd).toBe("2");
  expect(xml.emitente).toBe("11");
  expect(() =>
    lerXML(Buffer.from('<!DOCTYPE doc [<!ENTITY x "x">]><doc/>')),
  ).toThrow();
  expect(() => formato("application/pdf", Buffer.from("sem PDF"))).toThrow();
});
describe.skipIf(!url)("Compras e fiscal", () => {
  afterAll(encerrarPool);
  async function montar(n = 3) {
    if (!url || /neon|vercel/.test(url))
      throw Error("Somente banco descartável");
    const ent = (await one("SELECT id FROM entidades WHERE nome_curto='CRAC'"))!
      .id;
    const cc = (await one("SELECT id FROM centros_custo WHERE codigo='FUT'"))!
      .id;
    const comp = await f.pessoa(ent, "compras"),
      exec = await f.delegadoTeste(await f.pessoa(ent, "administrativo")),
      fin = await f.pessoa(ent, "financeiro");
    const base = pd.PedidoEntrada.parse({
      entidade_id: ent,
      fornecedor_id: await f.fornecedor(),
      natureza: "servico",
      condicao_pagamento: f.ddl,
      frete: 0,
      desconto_geral: 0,
      chave_envio: randomUUID(),
      itens: [
        {
          descricao: "Transporte de teste",
          unidade: "un",
          quantidade: 2,
          valor_unitario: 500,
          desconto: 0,
          rateio: [{ centro_custo_id: cc, percentual: 100 }],
        },
      ],
    });
    await expect(pd.criarPedido(comp, base, false)).rejects.toThrow(/direto/);
    const d = await f.requisitar(base, exec);
    const { id } = await pd.criarPedido(comp, d, false);
    await f.instruir(id, comp, exec, n);
    return { id, comp, exec, fin, d };
  }
  it("três propostas, escolha mais cara, entrega parcial, conferência e duas baixas sem duplicar", async () => {
    const { id, comp, exec, fin } = await montar();
    await pd.enviarParaAprovacao(comp, id);
    await expect(
      pd.aprovarPedido(comp, id, null, randomUUID()),
    ).rejects.toThrow(/montou/);
    await expect(f.enviar(id, comp)).rejects.toThrow();
    await pd.aprovarPedido(exec, id, "Aprovação de teste", randomUUID());
    await f.enviar(id, comp);
    const pi = (await one(
      "SELECT id FROM cmp_pedido_itens WHERE pedido_id=$1",
      [id],
    ))!.id;
    const numero = String(Date.now());
    const receber = () =>
      rc.registrarRecebimento(
        comp,
        rc.RecebimentoEntrada.parse({
          pedido_id: id,
          data_recebimento: f.hoje(),
          documento: {
            tipo: "nfse",
            municipio: "Catalão",
            numero,
            serie: "1",
            data_emissao: f.hoje(),
            valor_total: 1000,
          },
          chave_envio: randomUUID(),
          itens: [{ pedido_item_id: pi, quantidade: 1 }],
        }),
      );
    expect((await receber()).titulo).toBeNull();
    const doc = (await one(
      "SELECT id FROM fin_documentos_fiscais WHERE numero=$1",
      [numero],
    ))!.id;
    const d = await f.dadosRevisao(doc, fin, true);
    const original = (await one(
      "SELECT hash FROM fin_dossie WHERE documento_id=$1 AND finalidade='original'",
      [doc],
    ))!;
    await expect(
      query(
        "INSERT INTO fin_dossie(documento_id,finalidade,mime,nome,hash,original,usuario_id) VALUES($1,'original','application/pdf','outro.pdf',$2,'x',$3)",
        [doc, original.hash, fin.id],
      ),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      query("UPDATE cmp_pedido_itens SET valor_unitario=1 WHERE id=$1", [pi]),
    ).rejects.toThrow(/Reabra/);

    const revisar = (x: typeof d) =>
      transaction((c) => conferir(c, fin, doc, x));
    await expect(revisar(d)).rejects.toThrow(/Quantidades/);
    await receber();
    for (const alter of [
      { emitente: f.cnpj() },
      { tomador: "" },
      { ambigua: true },
      { cancelada: true },
      { numero: "999" },
      { retencoes: [] },
    ]) {
      await expect(revisar({ ...d, ...alter })).rejects.toThrow();
    }
    expect(
      await query("SELECT id FROM fin_titulos WHERE origem_id=$1", [doc]),
    ).toHaveLength(0);
    await revisar(d);
    await expect(revisar(d)).rejects.toThrow();
    const ts = await query(
      "SELECT t.id,t.valor_total::float valor,p.id parcela FROM fin_titulos t JOIN fin_parcelas p ON p.titulo_id=t.id WHERE split_part(origem_id,'#',1)=$1 ORDER BY 2 DESC",
      [doc],
    );
    expect(ts.map((x) => x.valor)).toEqual([900, 100]);
    for (const t of ts) {
      const dados = NovaBaixa.parse({
        parcela_id: t.parcela,
        data_baixa: f.hoje(),
        valor: t.valor,
        chave_envio: randomUUID(),
        ...(await f.prova(t.id, fin)),
      });
      await expect(
        baixarParcela(fin, { ...dados, favorecido: f.cnpj() }),
      ).rejects.toThrow(/favorecido/);
      await pagarTeste(fin, dados);
    }
    const pc = (await one("SELECT numero FROM cmp_pedidos WHERE id=$1", [id]))!
      .numero;
    const movs = (await movimentos()).filter((x) => x.descricao.includes(pc));
    expect(movs.reduce((s, x) => s + x.valor, 0)).toEqual(1000);
    expect(movs.every((x) => x.estagio === "realizado")).toBe(true);
  }, 15000);
  it("exceção exige prova e autorização, mudança de preço invalida decisão", async () => {
    const { comp, exec, fin, id, d } = await montar(1);
    await expect(pd.enviarParaAprovacao(comp, id)).rejects.toThrow(/Mínimo/);
    const arq = await f.arquivo(comp, id, "excecao");
    await transaction((c) =>
      ajustar(
        c,
        comp,
        id,
        "excecao",
        "Justificativa de exclusividade",
        "exclusivo",
        arq,
      ),
    );
    await pd.enviarParaAprovacao(comp, id);
    await pd.aprovarPedido(exec, id, "Ato da delegação", randomUUID());
    await transaction((c) =>
      ajustar(c, comp, id, "reabrir", "Novo preço negociado", "", ""),
    );
    await pd.atualizarPedido(comp, id, { ...d, frete: 1 });
    await expect(f.enviar(id, comp)).rejects.toThrow();
    expect((await pd.obterPedido(fin, id))?.status).toBe("devolvido");
  });
});

it("links de anexo expiram e pertencem à sessão autorizada", async () => {
  const { assinarRequisicao, validarLinkAnexo } =
    await import("@/server/fiscal/arquivos");
  const antes = process.env.DOCUMENTOS_CHAVE;
  try {
    process.env.DOCUMENTOS_CHAVE = "42".repeat(32);
    const id = randomUUID(),
      u = randomUUID(),
      qs = new URLSearchParams(assinarRequisicao(id, u));
    expect(validarLinkAnexo(qs, id, u)).toBe(true);
    expect(validarLinkAnexo(qs, id, randomUUID())).toBe(false);
    qs.set("e", "1");
    expect(validarLinkAnexo(qs, id, u)).toBe(false);
  } finally {
    if (antes) process.env.DOCUMENTOS_CHAVE = antes;
    else delete process.env.DOCUMENTOS_CHAVE;
  }
});

it("DDL de aceite usa a data mais recente e uma única condição", () => {
  expect(
    vencimentoDDL(
      { base: "aceite", dias: 20, uteis: false, feriados: [] },
      "2026-12-03",
      "2026-12-01",
      "2026-12-10",
    ),
  ).toBe("2026-12-30");
});
it("XML com cancelamento e emissor ambíguo sinaliza revisão", () => {
  const v = lerXML(
    Buffer.from(
      "<proc><emit><CNPJ>12</CNPJ><CNPJ>13</CNPJ></emit><evento><cStat>101</cStat></evento></proc>",
    ),
  );
  expect(v.cancelada).toBe(true);
  expect(v.ambiguos).toContain("emissor");
});
