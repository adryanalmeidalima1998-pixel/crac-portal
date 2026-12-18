import {pagarTeste} from "./tesouraria-fixture"
import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { query, transaction, encerrarPool } from "@/server/db";
import { dvCNPJ } from "@/lib/documentos-fiscais";
import { executarPublico, hash, abrir } from "@/server/fornecedores/portal";
import { operar, painel } from "@/server/fornecedores/gestao";
import { validar, hoje } from "@/server/fornecedores/regras";
import {
  painelFontes,
  classificarOrigem,
  RateioForm,
} from "@/server/finance/fontes";
import {
  abrirAdiantamento,
  baixarParcela,
  NovaBaixa,
  estornarBaixa,
  criarTitulo,
  NovoTitulo,
} from "@/server/finance/titulos";
import { movimentos } from "@/server/finance/gerencial";
import {
  RecebimentoEntrada,
  registrarRecebimento,
} from "@/server/compras/recebimentos";
import type { Usuario } from "@/server/auth";
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const form = (o: Record<string, string | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const first = async (sql: string, args: unknown[] = []) =>
  (await query<any>(sql, args))[0];
const pdf = () =>
  new File(["%PDF-1.5 teste"], "teste.pdf", { type: "application/pdf" });
describe.skipIf(!url)(
  "Recursos e habilitação em PostgreSQL descartável",
  () => {
    const suf = randomUUID().slice(0, 8),
      base = "AZ01" + suf.toUpperCase(),
      documento = base + dvCNPJ(base);
    let u: Usuario, ent: string, par: string, id: string, segredo: string;
    const acao = (op: string, obj: Record<string, string | File> = {}) =>
      operar(u, form({ id, op, ...obj }));
    const dados = {
      op: "novo",
      nome: "Empresa de teste",
      fantasia: "Exemplo",
      documento: documento.toLowerCase(),
      email: suf + "@teste.invalid",
      telefone: "62000000000",
      representante: "Representante fictício",
      cidade: "Catalão",
      endereco: "Rua teste",
      categorias: "Transporte",
      cobertura: "Regional",
      capacidade: "Diária",
      referencias: "",
      condicoes: "A combinar",
      aceite: "on",
    };
    beforeAll(async () => {
      if (!["127.0.0.1", "localhost"].includes(new URL(url!).hostname))
        throw new Error("Use banco descartável local");
      u = await first(
        "INSERT INTO usuarios(nome,email,perfil,senha_hash,trocar_senha) VALUES('Teste',$1,'admin','x',false) RETURNING *",
        [suf + "@teste.invalid"],
      );
      ent = (
        await first(
          "INSERT INTO entidades(nome,nome_curto,tipo) VALUES($1,$1,'outra') RETURNING id",
          ["Teste " + suf],
        )
      ).id;
      par = (
        await first(
          "INSERT INTO parceiros(tipo_pessoa,nome,documento,papeis,email) VALUES('PJ','Original',$1,'{cliente,patrocinador,fornecedor}','original@teste.invalid') RETURNING id",
          [documento],
        )
      ).id;
      process.env.FORNECA_ENTIDADE = ent;
      process.env.FORNECA_CHAVE = randomBytes(32).toString("hex");
      process.env.FORNECA_PRIVACIDADE = "teste.invalid";
    });
    afterAll(encerrarPool);
    it("não permite alteração por documento repetido nem acesso com código inválido", async () => {
      const r = await executarPublico(form(dados), suf);
      segredo = r.segredo!;
      expect(segredo).toHaveLength(64);
      id = (
        await first("SELECT id FROM forn_protocolos WHERE segredo_hash=$1", [
          hash(segredo),
        ])
      ).id;
      await executarPublico(form(dados), suf);
      expect(
        (await painel(u, id)).lista.find((x) => x.id === id).duplicado,
      ).toBe(true);
      expect(
        (await first("SELECT nome FROM parceiros WHERE id=$1", [par])).nome,
      ).toBe("Original");
      await expect(
        executarPublico(form({ op: "consultar", segredo: randomUUID() }), suf),
      ).rejects.toThrow(/localizado/);
      await expect(
        executarPublico(form({ op: "anexar", segredo, arquivo: pdf() }), suf),
      ).rejects.toThrow(/indisponível/);
      await expect(
        operar({ ...u, perfil: "cozinha" }, form({ id, op: "contato" })),
      ).rejects.toThrow();
      await expect(
        executarPublico(form({ ...dados, site: "bot" }), suf),
      ).rejects.toThrow();
    });
    it("exige confirmação, preserva evidência privada e rejeita troca de conta", async () => {
      await acao("contato", { referencia: "Conferência de teste" });
      await executarPublico(
        form({
          op: "anexar",
          segredo,
          banco: "Banco de teste 0000",
          arquivo: pdf(),
        }),
        suf,
      );
      const a = await first(
        "SELECT * FROM forn_arquivos WHERE protocolo_id=$1",
        [id],
      );
      expect(a.conteudo.includes("%PDF")).toBe(false);
      expect(hash(abrir(a.conteudo, id + a.hash))).toBe(a.hash);
      await expect(
        executarPublico(
          form({ op: "anexar", segredo, banco: "Outra conta 1111" }),
          suf,
        ),
      ).rejects.toThrow(/novo protocolo/);
      await expect(
        acao("banco", { titular: "divergente", confirma: "on" }),
      ).rejects.toThrow(/titularidade/);
      await acao("banco", {
        titular: documento,
        confirma: "on",
        arquivo: pdf(),
        referencia: "Validação de teste",
      });
      await expect(
        query("UPDATE forn_protocolos SET banco='outro' WHERE id=$1", [id]),
      ).rejects.toThrow(/revalidação/);
    });
    it("revalida os quatro pontos, distingue certidão, falha e sanção, preserva cadastro e papéis", async () => {
      const checar = (
        etapa: "pagamento" | "cotacao" | "escolha" | "autorizacao",
      ) => transaction((c) => validar(c, ent, par, "material", [], etapa));
      const decisao = {
        estado: "habilitado",
        validade: "2090-01-01",
        vinculo: par,
        criterio: "Ato sintético",
        referencia: "Teste aprovado",
        conferido: "on",
      };
      for (const etapa of [
        "cotacao",
        "escolha",
        "autorizacao",
        "pagamento",
      ] as const) {
        await acao("regra", {
          entidade: ent,
          etapa,
          contrato: "material",
          item: "federal",
          inicio: "2020-01-01",
          fim: "2090-01-01",
          ato: "Teste de regra",
        });
        await expect(checar(etapa)).rejects.toThrow(/confirme/);
      }
      await acao("decidir", decisao);
      expect(
        await first("SELECT nome,email,papeis FROM parceiros WHERE id=$1", [
          par,
        ]),
      ).toEqual({
        nome: "Original",
        email: "original@teste.invalid",
        papeis: ["cliente", "patrocinador", "fornecedor"],
      });
      let regra = "";
      const avaliar = (
        item: string,
        resultado: string,
        validade = "2090-01-01",
      ) =>
        acao("conferencia", {
          item,
          resultado,
          regra,
          consulta: "2021-01-01",
          validade,
          arquivo: pdf(),
          referencia: "Teste 001",
          escopo: "Revisão por documento",
          fonte: "Fonte de teste",
        });
      await avaliar("federal", "regular", "2022-01-01");
      await expect(checar("escolha")).rejects.toThrow(/renove/);
      await avaliar("federal", "falha");
      await expect(checar("pagamento")).rejects.toThrow(/indisponível/);
      await avaliar("federal", "cpend");
      await checar("pagamento");
      await acao("regra", {
        entidade: ent,
        etapa: "pagamento",
        contrato: "material",
        item: "sancoes",
        inicio: "2020-01-01",
        fim: "2090-01-01",
        ato: "Regra específica",
      });
      regra = (
        await first(
          "SELECT id FROM forn_regras WHERE entidade_id=$1 AND 'sancoes'=ANY(requisitos)",
          [ent],
        )
      ).id;
      await avaliar("sancoes", "revisao");
      await expect(checar("pagamento")).rejects.toThrow(/revisão/);
      await avaliar("sancoes", "sem_efeito");
      await checar("pagamento");
      await acao("decidir", { ...decisao, estado: "pendencia" });
      await expect(checar("pagamento")).rejects.toThrow(/Pendência/);
      await transaction((c) =>
        validar(c, ent, par, "servico", [], "pagamento"),
      );
    });
    it("uma pendência obrigatória impede a baixa real e não altera o caixa", async () => {
      await acao("regra", {
        entidade: ent,
        etapa: "pagamento",
        contrato: "direto",
        item: "habilitacao",
        inicio: "2020-01-01",
        fim: "2090-01-01",
        ato: "Regra do teste",
      });
      const cc = (
        await first(
          "INSERT INTO centros_custo(nome,entidade_id) VALUES($1,$2) RETURNING id",
          ["Direto " + suf, ent],
        )
      ).id;
      const nd = (
        await first(
          "INSERT INTO categorias(nome,tipo) VALUES($1,'despesa') RETURNING id",
          ["Direto " + suf],
        )
      ).id;
      const t = await criarTitulo(
        u,
        NovoTitulo.parse({
          tipo: "pagar",
          entidade_id: ent,
          parceiro_id: par,
          natureza_id: nd,
          centro_custo_id: cc,
          competencia: hoje(),
          descricao: "Pagamento de teste",
          valor_total: 11.91,
          parcelas: [{ valor: 11.91, vencimento: hoje() }],
          chave_envio: randomUUID(),
        }),
      );
      const parcela = (
        await first("SELECT id FROM fin_parcelas WHERE titulo_id=$1", [t.id])
      ).id;
      await expect(
        baixarParcela(
          u,
          NovaBaixa.parse({
            parcela_id: parcela,
            data_baixa: hoje(),
            valor: 11.91,
            chave_envio: randomUUID(),
          }),
        ),
      ).rejects.toThrow(/Pendência/);
      expect(
        await first("SELECT 1 FROM fin_baixas WHERE parcela_id=$1", [parcela]),
      ).toBeUndefined();
      await query(
        "UPDATE fin_titulos SET cancelado_em=now(),cancelado_por=$2,motivo_cancelamento='Encerramento de teste' WHERE id=$1",
        [t.id, u.id],
      );
    });
    it("dois termos, nota parcial, estorno, restituição, remanejamento e extrato reconciliado", async () => {
      await query(
        readFileSync("tests/sql/governanca-2027.sql", "utf8").replaceAll(
          "2027-",
          String(Number(hoje().slice(0, 4)) - 1) + "-",
        ),
      );
      const d = await painelFontes(u);
      const f = d.fontes.find(
        (x) => x.nome.startsWith("Fonte A ") && x.saldoExtrato === 60000,
      );
      expect(f).toMatchObject({
        liberado: 70000,
        restituicoes: 10000,
        realizado: 0,
        comprometido: 50000,
        saldo: 60000,
        conciliado: 60000,
      });
      expect(
        d.rubricas
          .filter((x) => x.fonte_id === f.id)
          .map((x) => Number(x.atualizado))
          .sort(),
      ).toEqual([250, 750]);
    });
    it("adiantamento, crédito parcial, caixa por objeto e nota sem duplicar compromisso", async () => {
      const dia = hoje(),
        ano = dia.slice(0, 4),
        inicio = ano + "-01-01",
        fim = ano + "-12-31";
      const conta = (
        await first(
          "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade,saldo_validado,data_saldo_inicial) VALUES($1,$2,true,now(),'fomento',true,$3) RETURNING id",
          ["Banco " + suf, ent, inicio],
        )
      ).id;
      const fonte = (
        await first(
          "INSERT INTO fin_fontes(nome,entidade_id,tipo,inicio,fim,restricoes,conta_id,status,evidencia,criado_por,aprovado_por,aprovado_em) VALUES($1,$2,'fomento',$3,$4,'Teste',$5,'ativa','Teste',$6,$6,now()) RETURNING id",
          [suf, ent, inicio, fim, conta, u.id],
        )
      ).id;
      const cc = (
        await first(
          "INSERT INTO centros_custo(nome,entidade_id) VALUES($1,$2) RETURNING id",
          [suf, ent],
        )
      ).id;
      const nd = (
        await first(
          "INSERT INTO categorias(nome,tipo) VALUES($1,'despesa') RETURNING id",
          ["Compra teste " + suf],
        )
      ).id;
      await query("UPDATE cmp_parametros SET natureza_padrao_id=$1 WHERE id", [
        nd,
      ]);
      const nr = (
        await first(
          "INSERT INTO categorias(nome,tipo) VALUES($1,'receita') RETURNING id",
          ["Receita " + suf],
        )
      ).id;
      const rubrica = (
        await first(
          "INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,tipos,valor_original,evidencia,programa,gasto) VALUES($1,'Transporte',$2,$3,$4,$5,'{pedido,titulo}',100,'Teste','Base','Transporte') RETURNING id",
          [fonte, cc, nd, inicio, fim],
        )
      ).id;
      const pedido = (
        await first(
          "INSERT INTO cmp_pedidos(numero,entidade_id,fornecedor_id,origem,natureza,condicao_pagamento,total,subtotal,criado_por,chave_envio) VALUES($1,$2,$3,'direto','servico','Teste',100,100,$4,gen_random_uuid()) RETURNING id",
          [suf, ent, par, u.id],
        )
      ).id;
      const item = (
        await first(
          "INSERT INTO cmp_pedido_itens(pedido_id,ordem,descricao,unidade,quantidade,valor_unitario,valor_bruto,valor_liquido,valor_total) VALUES($1,1,'Teste','un',2,50,100,100,100) RETURNING id",
          [pedido],
        )
      ).id;
      await query(
        "INSERT INTO cmp_pedido_rateios(pedido_item_id,centro_custo_id,percentual,valor) VALUES($1,$2,100,100)",
        [item, cc],
      );
      const classificar = (programa: string) =>
        classificarOrigem(
          u,
          RateioForm.parse({
            id: pedido,
            origem: "pedido",
            programa,
            gasto: "Transporte",
            linhas: [
              {
                tipo: "despesa",
                fonte_id: fonte,
                rubrica_id: rubrica,
                valor: 100,
                evidencia: "Teste",
              },
            ],
          }),
        );
      await expect(classificar("Alto rendimento")).rejects.toThrow(
        /incompatível/,
      );
      await classificar("Base");
      await query("UPDATE cmp_pedidos SET status='aprovado' WHERE id=$1", [
        pedido,
      ]);
      await abrirAdiantamento(u, {
        pedido,
        limite: 20,
        vencimento: dia,
        evidencia: "Autorização de teste",
        chave: randomUUID(),
      });
      const ad = (
        await first(
          "SELECT titulo_id FROM fin_adiantamentos WHERE pedido_id=$1",
          [pedido],
        )
      ).titulo_id;
      const pagar = async (t: string, valor: number) =>
        pagarTeste(
          u,
          NovaBaixa.parse({
            parcela_id: (
              await first("SELECT id FROM fin_parcelas WHERE titulo_id=$1", [t])
            ).id,
            data_baixa: dia,
            valor,
            conta_id: conta,
            chave_envio: randomUUID(),
          }),
        );
      await expect(pagar(ad, 10)).rejects.toThrow(/caixa/);
      const cr = await criarTitulo(
        u,
        NovoTitulo.parse({
          tipo: "receber",
          entidade_id: ent,
          parceiro_id: par,
          natureza_id: nr,
          centro_custo_id: cc,
          competencia: inicio,
          descricao: "Liberação",
          valor_total: 100,
          parcelas: [{ valor: 100, vencimento: dia }],
          chave_envio: randomUUID(),
        }),
      );
      await classificarOrigem(
        u,
        RateioForm.parse({
          id: cr.id,
          origem: "titulo",
          programa: "",
          gasto: "",
          linhas: [
            {
              tipo: "liberacao",
              fonte_id: fonte,
              rubrica_id: rubrica,
              valor: 100,
              evidencia: "Teste",
            },
          ],
        }),
      );
      const b = await pagar(cr.id, 60.01);
      await expect(pagar(ad, 21)).rejects.toThrow(/adiantamento/);
      await pagar(ad, 20);
      await expect(estornarBaixa(u, b.id, "Teste de estorno")).rejects.toThrow(
        /negativo/,
      );
      await registrarRecebimento(
        u,
        RecebimentoEntrada.parse({
          pedido_id: pedido,
          data_recebimento: dia,
          documento: {
            tipo: "recibo",
            numero: suf,
            data_emissao: dia,
            valor_total: 50,
          },
          itens: [{ pedido_item_id: item, quantidade: 1 }],
          chave_envio: randomUUID(),
        }),
      );
      await pagar(ad, 29.99);
      expect(
        (await movimentos({ entidade: ent }))
          .filter((x) => x.tipo === "despesa")
          .reduce((v, x) => v + Math.round(x.valor * 100), 0),
      ).toBe(10000);
      expect(
        (await painelFontes(u)).fontes.find((x) => x.id === fonte),
      ).toMatchObject({
        saldo: 1002,
        liberado: 6001,
        realizado: 4999,
        comprometido: 5001,
      });
    });
    it("distingue limite, previsão e caixa carimbado em duas rubricas do mesmo centro", async () => {
      const g = await import("@/server/finance/fontes");
      const e = (
        await first(
          "INSERT INTO entidades(nome,nome_curto,tipo) VALUES($1,$1,'outra') RETURNING id",
          ["Fomento " + suf],
        )
      ).id;
      const inicio = hoje().slice(0, 4) + "-01-01",
        fim = hoje().slice(0, 4) + "-12-31";
      const conta = (
        await first(
          "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade,saldo_validado,data_saldo_inicial) VALUES($1,$2,true,now(),'fomento',true,$3) RETURNING id",
          ["Fomento " + suf, e, inicio],
        )
      ).id;
      const cc = (
        await first(
          "INSERT INTO centros_custo(nome,entidade_id) VALUES($1,$2) RETURNING id",
          ["CC " + suf, e],
        )
      ).id;
      const nd = (
        await first(
          "INSERT INTO categorias(nome,tipo) VALUES($1,'despesa') RETURNING id",
          ["Despesas " + suf],
        )
      ).id;
      const nr = (
        await first(
          "INSERT INTO categorias(nome,tipo) VALUES($1,'receita') RETURNING id",
          ["Entradas " + suf],
        )
      ).id;
      const fonte_id = await g.criarFonte(
        u,
        g.FonteForm.parse({
          entidade_id: e,
          nome: "Público " + suf,
          tipo: "fomento",
          inicio,
          fim,
          restricoes: "Teste",
          conta_id: conta,
          numero: suf,
          orgao: "Teste",
          fundamento: "Sintético",
          objeto: "Teste",
          plano_trabalho: "Teste",
          metas: "Metas",
          beneficiarios: "Atletas",
          contrapartidas: "Teste",
          valor_aprovado: 100,
          responsavel: "Teste",
          documento_ref: "Teste",
        }),
      );
      const rub = (programa: string) =>
        g.criarRubrica(
          u,
          g.RubricaForm.parse({
            fonte_id,
            nome: programa,
            programa,
            gasto: "Transporte",
            inicio,
            fim,
            centro_id: cc,
            natureza_id: nd,
            tipos: ["titulo"],
            valor_original: 50,
            evidencia: "Teste",
          }),
        );
      const a = await rub("Base"),
        b = await rub("Profissional");
      await g.designarAutoridade(u, fonte_id, "admin", "Cláusula fictícia");
      await g.cadastrarDesembolso(u, {
        fonte_id,
        rubrica_id: a,
        valor: 50,
        previsto_em: inicio,
        condicao: "Teste",
        referencia: "Inicial",
      });
      await g.ativarFonte(u, fonte_id, "Ato de teste");
      const gerar = async (tipo: "receber" | "pagar", rubrica_id: string) => {
        const t = await criarTitulo(
          u,
          NovoTitulo.parse({
            tipo,
            entidade_id: e,
            parceiro_id: par,
            natureza_id: tipo === "receber" ? nr : nd,
            centro_custo_id: cc,
            competencia: inicio,
            descricao: "Teste de destinação",
            valor_total: 10.03,
            parcelas: [{ valor: 10.03, vencimento: hoje() }],
            chave_envio: randomUUID(),
          }),
        );
        await classificarOrigem(
          u,
          RateioForm.parse({
            id: t.id,
            origem: "titulo",
            programa: "Profissional",
            gasto: "Transporte",
            linhas: [
              {
                tipo: tipo === "receber" ? "liberacao" : "despesa",
                fonte_id,
                rubrica_id,
                valor: 10.03,
                evidencia: "Teste",
              },
            ],
          }),
        );
        return (
          await first("SELECT id FROM fin_parcelas WHERE titulo_id=$1", [t.id])
        ).id;
      };
      const pagar = (parcela_id: string) =>
        pagarTeste(
          u,
          NovaBaixa.parse({
            parcela_id,
            valor: 10.03,
            data_baixa: hoje(),
            conta_id: conta,
            chave_envio: randomUUID(),
          }),
        );
      const cr = await gerar("receber", a),
        cp = await gerar("pagar", b);
      expect(
        (await painelFontes(u)).fontes.find((x) => x.id === fonte_id),
      ).toMatchObject({ previsto: 5000, saldo: 0, comprometido: 1003 });
      await pagar(cr);
      await expect(pagar(cp)).rejects.toThrow(/outra rubrica/);
      await expect(
        g.aprovarAditivo(u, {
          fonte_id,
          rubrica_de: a,
          rubrica_para: b,
          valor: 1,
          vigencia: inicio,
          motivo: "Teste",
          evidencia: "Teste",
          chave: randomUUID(),
        }),
      ).rejects.toThrow(/Programas distintos/);
      expect(
        (await painelFontes(u)).fontes.find((x) => x.id === fonte_id),
      ).toMatchObject({ saldo: 1003, realizado: 0 });
    });
  },
);
