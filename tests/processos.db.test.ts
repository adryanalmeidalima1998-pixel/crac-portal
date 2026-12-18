import {
  criarTitulo,
  NovoTitulo,
  obterTitulo,
  NovaBaixa,
} from "@/server/finance/titulos";
import { RateioForm, classificarOrigem } from "@/server/finance/fontes";
import { pagarTeste } from "./tesouraria-fixture";
import { it, expect, vi, afterAll,beforeAll } from "vitest";
import { randomUUID } from "node:crypto";
import { one, query, encerrarPool } from "@/server/db";
import * as base from "@/server/governanca/base";
import { processar } from "@/server/governanca/motor";
import { modelos } from "@/server/governanca/modelos";
import { prazo } from "@/server/governanca/reembolso";
import { Document, Packer, Paragraph } from "docx";
import { gerarPacote } from "@/server/governanca/minutas";
import { pessoa, fornecedor, hoje, cnpj } from "./compra-fixture";
import { cifrar } from "@/server/fiscal/arquivos";
if (process.env.TEST_DATABASE_URL)
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
beforeAll(async()=>{
 if(process.env.TEST_DATABASE_URL)await query("INSERT INTO categorias(nome,tipo) SELECT 'Despesa sintética de governança','despesa' WHERE NOT EXISTS (SELECT FROM categorias WHERE tipo='despesa' AND ativo)");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await encerrarPool();
});
it("prazo corrido e justificativa", () => {
  expect(() => prazo("2026-01-01", "2026-01-11")).not.toThrow();
  expect(() => prazo("2026-01-01", "2026-01-12")).toThrow();
  expect(() =>
    prazo("2026-01-01", "2026-01-12", "Justificativa excepcional"),
  ).not.toThrow();
});
const db = it.skipIf(!process.env.TEST_DATABASE_URL);
async function first(sql: string, v: unknown[] = []) {
  return (await one(sql, v))!;
}
function enviar(
  u: base.U,
  e: string,
  tipo: string,
  passo: string,
  campos: Record<string, string>,
) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ entidade: e, tipo, passo, ...campos }))
    f.set(k, v);
  return processar(u, f, modelos);
}
db(
  "solicitação, rejeição de duplicidade, dupla alçada e limite parcial em título único",
  async () => {
    process.env.DOCUMENTOS_CHAVE ??= "ab".repeat(32);
    const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
      .id;
    const [s, p, t, f] = await Promise.all([
      pessoa(e, "executivo"),
      pessoa(e, "presidencia"),
      pessoa(e, "financeiro"),
      pessoa(e, "financeiro"),
    ]);
    const emissor = await fornecedor(),
      cpf = "52998224725";
    const pf = (
      await first(
        "INSERT INTO parceiros(tipo_pessoa,nome,documento,papeis) VALUES('PF','Solicitante de teste',$1,'{cliente}') RETURNING id",
        [cpf],
      )
    ).id;
    for (const [u, func] of [
      [s.id, "solicitante"],
      [p.id, "presidente"],
      [t.id, "tesoureiro"],
    ])
      await query(
        "INSERT INTO gov_designacoes(entidade,usuario,funcao,parceiro,inicio,fim,teto,ato) VALUES($1,$2,$3,$4,'2020-01-01','2099-01-01',200,'ato sintético')",
        [e, u, func, pf],
      );
    const conta = (
      await first(
        "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade) VALUES($1,$2,true,now(),'operacional') RETURNING id",
        [randomUUID(), e],
      )
    ).id;
    const fonte = (
      await first(
        "INSERT INTO fin_fontes(entidade_id,nome,tipo,inicio,fim,restricoes,conta_id,status,evidencia,criado_por,aprovado_por,aprovado_em) VALUES($1,$2,'proprio','2020-01-01','2099-01-01','teste',$3,'ativa','ato',$4,$5,now()) RETURNING id",
        [e, randomUUID(), conta, f.id, p.id],
      )
    ).id;
    const rubrica = (
      await first(
        "INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,tipos,valor_original,evidencia,programa,gasto) VALUES($1,'Urgência',(SELECT id FROM centros_custo WHERE codigo='FUT'),(SELECT id FROM categorias WHERE tipo='despesa' AND ativo LIMIT 1),'2020-01-01','2099-01-01','{titulo}',500,'teste','profissional','transporte') RETURNING id",
        [fonte],
      )
    ).id;
    const arq = vi
      .spyOn(base, "arquivo")
      .mockImplementation(
        async (c, u, e, area, fin) =>
          (
            await c.query(
              "INSERT INTO gov_arquivos(entidade,autor,area,finalidade,nome,mime,hash,conteudo) VALUES($1,$2,$3,$4,'teste','application/pdf',$5,'x') RETURNING id",
              [e, u.id, area, fin, randomUUID()],
            )
          ).rows[0].id,
      );
    const dados = {
      objeto: "transporte",
      data: hoje(),
      valor: "90",
      local: "teste",
      finalidade: "jogo",
      urgencia: "Veículo indisponível para partida",
      rubrica,
      emissor,
      especie: "nfse",
      numero: "98",
      municipio: "Teste",
      destinatario: "clube",
      declaracao:
        "Despesa do clube paga por mim sem duplicação ou fracionamento",
    };
    const go = (u: base.U, n: string, d: Record<string, string>) =>
      enviar(u, e, "reembolso", n, d);
    await go(s, "Solicitar reembolso", dados);
    await expect(go(s, "Solicitar reembolso", dados)).rejects.toThrow(
      /utilizada/,
    );
    const { id, dados: d } = await first(
      "SELECT * FROM gov_processos WHERE autor=$1",
      [s.id],
    );
    await go(p, "Aprovar limite", {
      id,
      versao: "1",
      limite: "60",
      parecer: "teste",
    });
    await expect(
      go(t, "Confirmar o mesmo limite", {
        id,
        versao: "2",
        confirmado: "90",
        parecer: "teste",
      }),
    ).rejects.toThrow();
    await go(t, "Confirmar o mesmo limite", {
      id,
      versao: "2",
      confirmado: "60",
      parecer: "teste",
    });
    const titulo = {
      id,
      versao: "3",
      vencimento: hoje(),
      verificacao: "Regular",
      conferido:
        "Documentos válidos sem retenção pendente e beneficiário confirmado",
    };
    await expect(go(f, "Conferir e gerar título", titulo)).rejects.toThrow(
      /Titularidade/,
    );
    const b = Buffer.from(
      JSON.stringify({
        documento: cpf,
        tipo: "cpf",
        pix: cpf,
        inicio: "2020-01-01",
        fim: "2099-01-01",
      }),
    );
    await query(
      "INSERT INTO fin_destinos(entidade,parceiro,dados,hash,mascara,inicio,fim,prova,autor,revisor,estado) VALUES($1,$2,$3,$4,'teste','2020-01-01','2099-01-01',$5,$6,$7,'validado')",
      [e, pf, cifrar(b, base.sha(b)), base.sha(b), d.prova, f.id, t.id],
    );
    await go(f, "Conferir e gerar título", titulo);
    await expect(go(f, "Conferir e gerar título", titulo)).rejects.toThrow(
      /alterado/,
    );
    expect(
      await query(
        "SELECT valor_total::float total FROM fin_titulos WHERE origem_id=$1",
        [id],
      ),
    ).toEqual([{ total: 60 }]);
    const natureza = (
      await first(
        "INSERT INTO categorias(nome,tipo) VALUES($1,'receita') RETURNING id",
        [randomUUID()],
      )
    ).id;
    const centro = (
      await first("SELECT id FROM centros_custo WHERE codigo='FUT'")
    ).id;
    const rec = await criarTitulo(
      f,
      NovoTitulo.parse({
        tipo: "receber",
        parceiro_id: pf,
        entidade_id: e,
        natureza_id: natureza,
        centro_custo_id: centro,
        competencia: hoje(),
        descricao: "Crédito sintético",
        valor_total: 100,
        parcelas: [{ vencimento: hoje(), valor: 100 }],
        chave_envio: randomUUID(),
      }),
    );
    await classificarOrigem(
      p,
      RateioForm.parse({
        programa: "",
        gasto: "",
        origem: "titulo",
        id: rec.id,
        linhas: [
          {
            tipo: "liberacao",
            fonte_id: fonte,
            rubrica_id: rubrica,
            valor: 100,
            evidencia: "Liberação comprovada",
          },
        ],
      }),
    );
    const parcela = async (t: string) =>
      (await first("SELECT id FROM fin_parcelas WHERE titulo_id=$1", [t])).id;
    const baixa = async (t: string, valor: number) =>
      pagarTeste(
        f,
        NovaBaixa.parse({
          parcela_id: await parcela(t),
          valor,
          data_baixa: hoje(),
          conta_id: conta,
          forma: "pix",
          chave_envio: randomUUID(),
        }),
      );
    await baixa(rec.id, 100);
    const tituloId = (
      await first("SELECT titulo FROM fin_reembolsos WHERE id=$1", [id])
    ).titulo;
    await baixa(tituloId, 23.57);
    expect((await obterTitulo(f, tituloId))?.saldo).toBe(36.43);
    await expect(
      go(f, "Arquivar prestação", { id, versao: "4" }),
    ).rejects.toThrow(/saldo/);
    await baixa(tituloId, 36.43);
    await go(f, "Arquivar prestação", { id, versao: "4" });
    expect(
      (
        await first(
          "SELECT sum(CASE WHEN tipo='liberacao' THEN valor ELSE -valor END)::float saldo FROM fin_movimento_fonte WHERE fonte_id=$1",
          [fonte],
        )
      ).saldo,
    ).toBe(40);
    arq.mockRestore();
  },
);
import { situacaoCertidao } from "@/server/governanca/prestacao";
it("indisponibilidade não comprova regularidade e vencimento prevalece sobre resposta anterior", () => {
  const d = { validade: "2026-01-01", resposta: "regular" };
  expect(situacaoCertidao(d, "2026-01-02")).toBe("vencida");
  expect(situacaoCertidao({ ...d, resposta: "indisponível" })).toBe(
    "indisponível",
  );
});
import { reservar } from "@/server/governanca/elenco";
import { transaction } from "@/server/db";
db("dois compradores concorrem pelo último saldo do elenco", async () => {
  const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
      .id,
    u = await pessoa(e, "executivo");
  const pr = async () =>
    (
      await first(
        "INSERT INTO gov_processos(entidade,tipo,autor,estado,dados) VALUES($1,'proposta',$2,'negociação','{}') RETURNING id",
        [e, u.id],
      )
    ).id;
  const f = await pessoa(e, "financeiro"),
    p = await pessoa(e, "presidencia");
  const conta = (
    await first(
      "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade) VALUES($1,$2,true,now(),'operacional') RETURNING id",
      [randomUUID(), e],
    )
  ).id;
  const fonte = (
    await first(
      "INSERT INTO fin_fontes(entidade_id,nome,tipo,inicio,fim,restricoes,conta_id,status,evidencia,criado_por,aprovado_por,aprovado_em) VALUES($1,$2,'proprio','2020-01-01','2099-01-01','teste',$3,'ativa','ato',$4,$5,now()) RETURNING id",
      [e, randomUUID(), conta, f.id, p.id],
    )
  ).id;
  const r = await first(
    "INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,tipos,valor_original,evidencia,programa,gasto) VALUES($1,'Elenco QA',(SELECT id FROM centros_custo WHERE codigo='FUT'),(SELECT id FROM categorias WHERE tipo='despesa' AND ativo LIMIT 1),'2020-01-01','2099-01-01','{titulo}',500,'teste','profissional','transporte') RETURNING *",
    [fonte],
  );
  const envelope = await pr();
  const o = await first(
    "INSERT INTO fin_orcamento(entidade_id,centro_custo_id,natureza_id,competencia,valor) VALUES($1,$2,$3,'2042-01-01',100) RETURNING id",
    [e, r.centro_id, r.natureza_id],
  );
  await query(
    "INSERT INTO fut_envelopes VALUES($1,$2,$3,100,80,90,'2020-01-01','2099-01-01')",
    [envelope, o.id, r.id],
  );
  const atleta = (
    await first(
      "INSERT INTO squad(nome) VALUES('Candidato fictício') RETURNING id",
    )
  ).id;
  const vagas = await query("SELECT id FROM fut_montagem_vagas LIMIT 2");
  const res = await Promise.allSettled(
    vagas.map(async (v) => {
      const id = await pr();
      return transaction((c) =>
        reservar(
          c,
          id,
          { envelope, vaga: v.id, atleta, total: "60", expira: "2099-01-01" },
          true,
        ),
      );
    }),
  );
  expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  expect(
    (
      await first(
        "SELECT sum(valor)::int n FROM fut_reservas WHERE envelope=$1",
        [envelope],
      )
    ).n,
  ).toBe(60);
  const arq = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph(
              "{situacao_documento} {proposta_id} v{proposta_versao} {parte_nome} {clube_nome} {vigencia_inicio}",
            ),
          ],
        },
      ],
    }),
  );
  await transaction(async (c) => {
    await c.query("SAVEPOINT minutas");
    const novo = (
      await c.query(
        "INSERT INTO parceiros(tipo_pessoa,nome,documento,papeis) VALUES('PF','Teste minutas','11144477735','{cliente}') RETURNING id",
      )
    ).rows[0];
    await c.query("UPDATE entidades SET cnpj=coalesce(cnpj,$1) WHERE id=$2", [
      cnpj(),
      e,
    ]);
    await c.query("UPDATE squad SET parceiro_id=$1 WHERE id=$2", [
      novo.id,
      atleta,
    ]);
    const proposta = (
      await c.query(
        "UPDATE gov_processos SET versao=versao+1,estado='reservada',dados=$2 WHERE id=(SELECT id FROM fut_reservas WHERE envelope=$1) RETURNING id",
        [
          envelope,
          {
            atleta: String(atleta),
            total: "60",
            inicio: hoje(),
            fim: "2099-01-01",
            objeto: "Teste",
            mensal: "60",
            beneficios: "0",
            unico: "0",
          },
        ],
      )
    ).rows[0].id;
    const modelo = (
      await c.query(
        "INSERT INTO jur_modelos(tipo_id,origem,nome,versao,arquivo) SELECT id,'juridico','Teste',9999,$1 FROM jur_tipos LIMIT 1 RETURNING id",
        [arq],
      )
    ).rows[0].id;
    const primeiro = (
      await c.query(
        "INSERT INTO gov_processos(entidade,tipo,autor,estado,dados) VALUES($1,'biblioteca',$2,'homologado',$3) RETURNING id",
        [
          e,
          u.id,
          {
            modelo,
            hash: base.sha(arq),
            inicio: hoje(),
            validade: "2099-01-01",
            obrigatorios: "vigencia_inicio",
          },
        ],
      )
    ).rows[0].id;
    const pacote = await gerarPacote(c, e, { proposta, primeiro });
    expect(pacote.zip.file("minuta-1.docx")).toBeTruthy();
    await c.query("UPDATE jur_modelos SET ativo=false WHERE id=$1", [modelo]);
    await expect(gerarPacote(c, e, { proposta, primeiro })).rejects.toThrow(
      /sem aprovação/,
    );
    await c.query("ROLLBACK TO SAVEPOINT minutas");
  });
});
db("checklist de CLT pendente e encerramento com revogação", async () => {
  const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
      .id,
    u = await pessoa(e, "administrativo"),
    w = await pessoa(e, "comissao");
  const pf = (
    await first(
      "INSERT INTO parceiros(tipo_pessoa,nome,papeis) VALUES('PF','Pessoa de teste','{cliente}') RETURNING id",
    )
  ).id;
  const h = await first(
    "INSERT INTO rh_colaboradores(entidade_id,parceiro_id) VALUES($1,$2) RETURNING id",
    [e, pf],
  );
  const v = await first(
    "INSERT INTO rh_vinculos(colaborador_id,tipo,funcao,centro_custo_id,inicio) VALUES($1,'clt','Auxiliar',(SELECT id FROM centros_custo WHERE codigo='FUT'),current_date-5) RETURNING id",
    [h.id],
  );
  const g = await first(
    "INSERT INTO gov_processos(entidade,tipo,autor,estado,dados) VALUES($1,'admissao',$2,'conferido',$3) RETURNING id",
    [e, u.id, { vinculo: v.id }],
  );
  await query("INSERT INTO rh_admissoes(id,vinculo,usuario) VALUES($1,$2,$3)", [
    g.id,
    v.id,
    w.id,
  ]);
  await expect(
    enviar(
      await pessoa(e, "presidencia"),
      e,
      "admissao",
      "Autorizar vínculo formal",
      { id: g.id, versao: "1", parecer: "regular" },
    ),
  ).rejects.toThrow(/Ficha oficial/);
  await query(
    "INSERT INTO sessoes(token_hash,usuario_id,expira_em) VALUES($1,$2,now()+interval '1 day')",
    [randomUUID(), w.id],
  );
  await query("UPDATE rh_vinculos SET fim=current_date WHERE id=$1", [v.id]);
  expect(
    await query("SELECT 1 FROM sessoes WHERE usuario_id=$1", [w.id]),
  ).toHaveLength(0);
  expect(
    await query("SELECT 1 FROM rh_devolucoes WHERE vinculo=$1", [v.id]),
  ).toHaveLength(1);
});
import { simular } from "@/server/governanca/folha";
it("simulação sem falso zero, prêmio comprovado, teto de imagem e custo separado", () => {
  const d = {
    salario: "1000",
    imagem: "200",
    contratoImagem: "imagem",
    tetoImagem: "250",
    moradia: "0",
    alimentacao: "0",
    viagem: "0",
    premio: "0",
    outros: "0",
    retencoes: "50",
    adiantamento: "10",
    desconto: "0",
    encargos: "130",
  };
  expect(simular(d)).toEqual({ bruto: 120000, liquido: 114000, custo: 133000 });
  for (const ajuste of [{ salario: "" }, { premio: "30" }, { imagem: "251" }])
    expect(() => simular({ ...d, ...ajuste })).toThrow();
});
import { simulador, validarCampos } from "@/server/governanca/assinatura";
import { createHmac } from "node:crypto";
it("recusa campo ausente e mensagem adulterada", () => {
  const k = randomUUID(),
    s = createHmac("sha256", k).update("teste").digest("hex");
  expect(simulador.verificar("teste", s, k)).toBe(true);
  expect(simulador.verificar("outro", s, k)).toBe(false);
  expect(() => validarCampos({ clube_nome: "Clube" }, "parte_nome")).toThrow(
    /Campo/,
  );
});
import { depreciar } from "@/server/governanca/bens";
it("depreciação linear não ultrapassa o residual", () => {
  expect(depreciar(10000, 500, 10, 12)).toEqual({
    acumulada: 9500,
    liquido: 500,
  });
  expect(() => depreciar(100, 0, 0, 12)).toThrow();
});
import { prever } from "@/server/governanca/insumos";
it("histórico e embalagem sem comprar quando transferência atende", () => {
  expect(prever(50, 10, 40, 0, 6, 50, 50, 100, 0)).toMatchObject({
    transferir: 40,
    embalado: 0,
  });
  expect(prever(50, 10, 40, 0, 6, 50, 60, 100, 5)).toMatchObject({
    necessidade: 63,
    embalado: 18,
  });
});
import {
  disponivel,
  saldoPermuta,
  lerVendas,
} from "@/server/governanca/comercial";
it("permuta parcial, exclusividade e ticket sem duplicação", () => {
  expect(saldoPermuta(400000, 200000, 85000)).toBe(115000);
  expect(disponivel(10, 1, 1, true)).toBe(false);
  const l = "T1;venda;2026-01-01;100;3;25",
    csv = "ticket;tipo;data;bruto;taxa;repasse\n" + l;
  expect(lerVendas(csv)[0].repasse).toBe(2500);
  expect(() => lerVendas(csv + "\n" + l)).toThrow();
});
import { alertasProcessos } from "@/server/governanca/alertas";
db(
  "sugestão com alerta interno único, triagem e retorno por versão",
  async () => {
    const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
        .id,
      u = await pessoa(e, "cozinha"),
      a = await pessoa(e, "admin");
    await enviar(u, e, "sugestao", "Abrir sugestão", {
      objeto: "Leitura",
      assunto: "melhoria",
      pagina: "Cozinha",
      urgencia: "normal",
      contexto: "Aumentar texto",
      dispositivo: "Tablet",
    });
    const { id } = await first("SELECT id FROM gov_processos WHERE autor=$1", [
      u.id,
    ]);
    expect(
      (await alertasProcessos(a)).filter((r) => r.id === "gov-" + id),
    ).toHaveLength(1);
    await expect(
      enviar(u, e, "sugestao", "Iniciar triagem", { id, versao: "1" }),
    ).rejects.toThrow();
    await enviar(a, e, "sugestao", "Iniciar triagem", {
      id,
      versao: "1",
      responsavel: a.id,
      interno: "Triagem restrita",
    });
    const aviso = (await alertasProcessos(u)).find((r) => r.id === "gov-" + id);
    expect(aviso?.detalhe).toContain("triagem");
    expect(JSON.stringify(aviso)).not.toContain("restrita");
  },
);
import { nota } from "@/server/governanca/selecao";
it("ponderação técnica sem inferir salário", () => {
  expect(nota(5, 9, 75)).toBe(6);
  expect(() => nota(5, 9, 105)).toThrow();
});
import {
  previaExtrato,
  confirmarExtrato,
  consultarPrevia,
} from "@/server/finance/orcamento";
import { hashPassword } from "@/lib/password";
db(
  "prévia sem importar, outra entidade negada, arquivo imutável e código de uso único",
  async () => {
    process.env.DOCUMENTOS_CHAVE ??= "ab".repeat(32);
    const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
        .id,
      u = await pessoa(e, "financeiro"),
      v = await pessoa(e, "financeiro");
    const conta = (
      await first(
        "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade) VALUES($1,$2,true,now(),'operacional') RETURNING id",
        [randomUUID(), e],
      )
    ).id;
    const arq = new File(
      ["Data;Histórico;Valor\n10/12/2026;TED;32,13"],
      "teste.csv",
    );
    await previaExtrato(u, conta, arq);
    const r = await consultarPrevia(u, conta);
    expect(r?.linhas.length).toBe(1);
    expect(await consultarPrevia(v, conta)).toBeNull();
    await expect(confirmarExtrato(v, r!.id)).rejects.toThrow();
    expect(
      await query("SELECT 1 FROM fin_extratos WHERE conta_id=$1", [conta]),
    ).toHaveLength(0);
    await confirmarExtrato(u, r!.id);
    await expect(confirmarExtrato(u, r!.id)).rejects.toThrow();
    await previaExtrato(u, conta, arq);
    const d = await consultarPrevia(u, conta);
    expect(d?.repetidas).toBe(1);
    await expect(confirmarExtrato(u, d!.id)).rejects.toThrow(/importado/);
    const senha = randomUUID(),
      key = base.sha(senha);
    process.env.CRAC_TOTP = JSON.stringify({ [u.id]: key });
    await query("UPDATE usuarios SET senha_hash=$1 WHERE id=$2", [
      await hashPassword(senha),
      u.id,
    ]);
    const otp = base.codigo(key, Math.floor(Date.now() / 30000));
    await base.reforcar(u, senha, otp);
    await expect(base.reforcar(u, senha, otp)).rejects.toThrow();
  },
);
import { ensaio } from "@/server/governanca/integracoes";
db("falha recuperável, retry idempotente e escopo de integração", async () => {
  const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
      .id,
    u = await pessoa(e, "admin");
  await expect(ensaio(await pessoa(e, "cozinha"), e, false)).rejects.toThrow();
  expect(await ensaio(u, e, true)).toMatch(/Falha/);
  expect(await ensaio(u, e, false)).toMatch(/20,00/);
  expect(await ensaio(u, e, false)).toMatch(/duplicação/);
  expect(
    await query(
      "SELECT estado,tentativas FROM gov_importacoes WHERE entidade=$1",
      [e],
    ),
  ).toEqual([{ estado: "conferência", tentativas: 2 }]);
});
import {
  cadastrar,
  revisarBanco,
  Banco,
  destinoAtual,
} from "@/server/finance/tesouraria";
db(
  "mudança bancária bloqueia a conta anterior até nova decisão independente e alerta por divergência",
  async () => {
    const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
        .id,
      parceiro = await fornecedor();
    const documento = (
      await first("SELECT documento FROM parceiros WHERE id=$1", [parceiro])
    ).documento;
    process.env.DOCUMENTOS_CHAVE ??= "ab".repeat(32);
    const sim = vi
      .spyOn(base, "arquivo")
      .mockImplementation(
        async (c, u, e, area, fin) =>
          (
            await c.query(
              "INSERT INTO gov_arquivos(entidade,autor,area,finalidade,nome,mime,hash,conteudo) VALUES($1,$2,$3,$4,'teste','application/pdf',$5,'x') RETURNING id",
              [e, u.id, area, fin, randomUUID()],
            )
          ).rows[0].id,
      );
    const fator = vi.spyOn(base, "reforcar").mockResolvedValue();
    try {
      const u = await pessoa(e, "financeiro"),
        r = await pessoa(e, "presidencia");
      const d = Banco.parse({
        entidade: e,
        parceiro,
        banco: "Teste",
        conta: "1111",
        agencia: "22",
        titular: "Teste",
        documento,
        tipo: "cnpj",
        pix: documento,
        inicio: hoje(),
        fim: "2099-12-31",
      });
      const id = await cadastrar(u, d, new File([], "teste"), "", "");
      await expect(
        revisarBanco(
          u,
          id,
          true,
          "documento",
          "Prova oficial de teste",
          "",
          "",
        ),
      ).rejects.toThrow(/independente/);
      await revisarBanco(
        r,
        id,
        true,
        "documento",
        "Prova oficial de teste",
        "",
        "",
      );
      expect((await transaction((c) => destinoAtual(c, e, parceiro))).id).toBe(
        id,
      );
      const novo = await cadastrar(
        u,
        { ...d, conta: "2222" },
        new File([], "teste"),
        "",
        "",
      );
      await expect(
        transaction((c) => destinoAtual(c, e, parceiro)),
      ).rejects.toThrow();
      await revisarBanco(r, novo, false, "banco", "Revisão recusada", "", "");
      const x = await first(
        "SELECT texto,situacao FROM fin_correcoes WHERE parceiro=$1",
        [parceiro],
      );
      expect(x.situacao).toBe("rascunho");
      expect(x.texto).not.toContain(documento);
    } finally {
      sim.mockRestore();
      fator.mockRestore();
    }
  },
);
db(
  "instrumento com duas parcelas, diligência condicionada, saneamento e certidão indisponível",
  async () => {
    const e = (await first("SELECT id FROM entidades WHERE nome_curto='CRAC'"))
        .id,
      p = await pessoa(e, "presidencia"),
      f = await pessoa(e, "financeiro"),
      j = await pessoa(e, "juridico");
    const conta = (
      await first(
        "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade) VALUES($1,$2,true,now(),'fomento') RETURNING id",
        [randomUUID(), e],
      )
    ).id;
    const fonte = (
      await first(
        "INSERT INTO fin_fontes(entidade_id,nome,tipo,inicio,fim,restricoes,conta_id,status,evidencia,criado_por,aprovado_por,aprovado_em) VALUES($1,$2,'fomento','2020-01-01','2099-01-01','teste',$3,'ativa','ato',$4,$5,now()) RETURNING id",
        [e, randomUUID(), conta, f.id, p.id],
      )
    ).id;
    await query(
      "INSERT INTO fin_instrumentos(fonte_id,numero,orgao,objeto,fundamento,plano_trabalho,metas,beneficiarios,contrapartidas,valor_aprovado,responsavel,documento_ref) VALUES($1,'Teste','Teste','Teste','Teste','Teste','Teste','Teste','Teste',200,'Teste','Teste')",
      [fonte],
    );
    const parcelas = await query(
      "INSERT INTO fin_desembolsos(fonte_id,previsto_em,valor,condicao,referencia) VALUES($1,current_date,100,'condição','1'),($1,current_date+30,100,'condição','2') RETURNING id",
      [fonte],
    );
    const rubrica = (
      await first(
        "INSERT INTO fin_rubricas(fonte_id,nome,centro_id,natureza_id,inicio,fim,tipos,valor_original,evidencia,programa,gasto) VALUES($1,'Formação',(SELECT id FROM centros_custo WHERE codigo='FUT'),(SELECT id FROM categorias WHERE tipo='despesa' AND ativo LIMIT 1),'2020-01-01','2099-01-01','{titulo}',200,'teste','profissional','transporte') RETURNING id",
        [fonte],
      )
    ).id;
    const pf = (
      await first(
        "INSERT INTO parceiros(tipo_pessoa,nome,papeis) VALUES('PJ',$1,'{cliente}') RETURNING id",
        [randomUUID()],
      )
    ).id;
    const natureza = (
      await first(
        "INSERT INTO categorias(nome,tipo) VALUES($1,'receita') RETURNING id",
        [randomUUID()],
      )
    ).id;
    const centro = (
      await first("SELECT id FROM centros_custo WHERE codigo='FUT'")
    ).id;
    const rec = await criarTitulo(
      f,
      NovoTitulo.parse({
        tipo: "receber",
        parceiro_id: pf,
        entidade_id: e,
        natureza_id: natureza,
        centro_custo_id: centro,
        competencia: hoje(),
        descricao: "Crédito sintético",
        valor_total: 73.81,
        parcelas: [{ vencimento: hoje(), valor: 73.81 }],
        chave_envio: randomUUID(),
      }),
    );
    await classificarOrigem(
      p,
      RateioForm.parse({
        programa: "",
        gasto: "",
        origem: "titulo",
        id: rec.id,
        linhas: [
          {
            tipo: "liberacao",
            fonte_id: fonte,
            rubrica_id: rubrica,
            valor: 73.81,
            evidencia: "Liberação comprovada",
          },
        ],
      }),
    );
    const parcela = async (t: string) =>
      (await first("SELECT id FROM fin_parcelas WHERE titulo_id=$1", [t])).id;
    const baixa = async (t: string, valor: number) =>
      pagarTeste(
        f,
        NovaBaixa.parse({
          parcela_id: await parcela(t),
          valor,
          data_baixa: hoje(),
          conta_id: conta,
          forma: "pix",
          chave_envio: randomUUID(),
        }),
      );
    await baixa(rec.id, 73.81);
    const sim = vi.spyOn(base, "arquivo").mockResolvedValue(randomUUID());
    try {
      await enviar(f, e, "prestacao", "Abrir prestação", {
        fonte,
        parcela: parcelas[0].id,
        objeto: "Teste",de:hoje(),ate:hoje(),previa:"não",
        responsavel: f.id,
        condicao: "sim",
        regra: "Cláusula do teste",
      });
      const { id } = await first(
        "SELECT id FROM gov_processos WHERE tipo='prestacao' AND autor=$1",
        [f.id],
      );
      const acao = (u: base.U, n: string, v: number) =>
        enviar(u, e, "prestacao", n, {
          id,
          versao: String(v),
          parecer: "Teste",
          data: hoje(),
          protocolo: "Retorno",
          prazo: hoje(),
        });
      await acao(f, "Montar demonstrativo", 1);
      await expect(acao(p, "Aprovar internamente", 2)).rejects.toThrow(
        /conciliação/,
      );
      await query(
        "WITH ex AS (INSERT INTO fin_extratos(conta_id,arquivo_hash,formato,linhas,importado_por) VALUES ($1,$2,'csv',1,$3) RETURNING id) INSERT INTO fin_extrato_linhas(extrato_id,conta_id,data,valor,descricao,identificador,situacao,lancamento_id,regra,conciliado_por,conciliado_em) SELECT ex.id,$1,m.dia,m.valor,'Recebimento parcial',$2,'conciliado',m.lancamento_id,'manual',$3,now() FROM ex,fin_movimento_fonte m WHERE m.fonte_id=$4",
        [conta, base.sha(randomUUID()), f.id, fonte],
      );
      await expect(acao(p, "Aprovar internamente", 2)).rejects.toThrow(
        /Reabra/,
      );
      await acao(f, "Reabrir conferência", 2);
      await acao(f, "Montar demonstrativo", 3);
      await acao(p, "Aprovar internamente", 4);
      const indice = JSON.parse(
        (await first("SELECT dados FROM gov_processos WHERE id=$1", [id])).dados
          .indice,
      );
      expect(indice).toHaveLength(1);
      expect(Number(indice[0].valor)).toBe(73.81);
      expect(indice[0].extrato).toBeTruthy();
      await acao(f, "Registrar protocolo externo", 5);
      await acao(f, "Registrar análise", 6);
      await acao(f, "Registrar diligência", 7);
      const proxima = () =>
        enviar(f, e, "parcela", "Preparar minuta", {
          prestacao: id,
          parcela: parcelas[1].id,
          responsavel: f.id,
          documentos: "Ato de teste",
        });
      await expect(proxima()).rejects.toThrow(/saneamento/);
      await acao(f, "Anexar resposta", 8);
      await acao(f, "Registrar protocolo externo", 9);
      await proxima();
      await enviar(j, e, "regularidade", "Configurar certidão", {
        objeto: "Teste",
        fonte,
        orgao: "Teste",
        url: "https://teste.invalid",
        responsavel: f.id,
        prazo: hoje(),
        periodicidade: "15",
        criterio: "Teste",
        efeito: "bloquear parcela",
      });
      await query("SELECT gov_verificar_certidoes($1)", [e]);
      await query("SELECT gov_verificar_certidoes($1)", [e]);
      expect(
        await query("SELECT * FROM gov_tarefas WHERE usuario=$1", [f.id]),
      ).toHaveLength(1);
      await expect(proxima()).rejects.toThrow(/Certidão/);
      const mov = await first(
        "SELECT count(*)::int n, sum(valor)::text valor FROM fin_movimento_fonte WHERE fonte_id=$1",
        [fonte],
      );
      expect(mov).toEqual({ n: 1, valor: "73.81" });
    } finally {
      sim.mockRestore();
    }
  },
);
