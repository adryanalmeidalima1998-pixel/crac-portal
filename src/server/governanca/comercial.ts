import { passo as p, opcoes, type Modelo } from "./motor";
import { cent, exigir, sha, hoje } from "./base";
import { z } from "zod";
const com = "comercial",
  fin = "financeiro",
  pre = "presidencia",
  leitura = "presidencia,financeiro,comercial";
opcoes.oportunidade =
  "SELECT id,numero nome FROM com_oportunidades WHERE entidade_id=$1";
opcoes.direito =
  "SELECT id,dados->>'objeto' nome FROM gov_processos WHERE entidade=$1 AND tipo='direito' AND estado='disponível'";
opcoes.recebimento =
  "SELECT r.id,r.numero nome FROM cmp_recebimentos r JOIN cmp_pedidos p ON p.id=r.pedido_id WHERE p.entidade_id=$1 AND r.status='confirmado'";
export const direito: Modelo = {
  nome: "Inventário comercial",
  grupo: 17,
  leitura,
  rota: "/comercial",
  texto:
    "Cadastre uma propriedade por código e temporada. Reserva e venda consomem a mesma disponibilidade.",
  passos: [
    p(
      "",
      "disponível",
      "Cadastrar direito",
      com,
      "objeto:Descrição|codigo:Código do espaço|temporada:Temporada:number|canal:Canal ou local|unidade:Unidade|quantidade:Capacidade:number|referencia:Preço de referência:number|exclusivo:Exclusividade:=sim,não|foto:Foto autorizada:file:?",
    ),
  ],
  async validar({ d }) {
    exigir(+d.quantidade > 0, "Capacidade inválida.");
  },
};
export function disponivel(
  cap: number,
  ocupado: number,
  n: number,
  exclusivo: boolean,
) {
  return n > 0 && ocupado + n <= cap && (!exclusivo || ocupado === 0);
}
export const pacote: Modelo = {
  nome: "Pacotes e contrapartidas",
  grupo: 17,
  leitura,
  rota: "/comercial/funil",
  texto:
    "Escolha de três a cinco opções. A proposta não firma contrato nem registra receita.",
  passos: [
    p(
      "",
      "proposto",
      "Preparar proposta",
      com,
      "objeto:Título|oportunidade:Oportunidade:oportunidade|direito:Direito comercial:direito|quantidade:Quantidade:number|validade:Validade:date|contato:Contato institucional|" +
        [1, 2, 3, 4, 5]
          .map(
            (n) =>
              "opcao" +
              n +
              ":Pacote " +
              n +
              " e contrapartidas:text" +
              (n > 3 ? ":?" : "") +
              "|preco" +
              n +
              ":Preço " +
              n +
              ":number" +
              (n > 3 ? ":?" : ""),
          )
          .join("|"),
    ),
    p(
      "proposto",
      "reservado",
      "Reservar opção",
      pre,
      "escolha:Opção:=1,2,3,4,5|parecer:Fundamento",
      true,
    ),
    p(
      "reservado",
      "vendido",
      "Vincular contrato",
      com,
      "contrato:Contrato:contrato",
    ),
    p(
      "vendido",
      "entregue",
      "Comprovar entrega",
      com,
      "evidencia:Prova de entrega:file",
    ),
    p(
      "proposto,reservado",
      "cancelado",
      "Liberar espaço",
      com,
      "parecer:Motivo",
    ),
  ],
  async validar({ c, d, acao: a }) {
    for (const n of [1, 2, 3, 4, 5])
      exigir(!!d["opcao" + n] === !!d["preco" + n], "Confira preços e opções.");
    if (a === "proposto")
      exigir(
        Number.isInteger(+d.quantidade) && +d.quantidade > 0,
        "Informe uma quantidade inteira positiva.",
      );
    if (a === "reservado") {
      const b = (
        await c.query(
          "SELECT dados FROM gov_processos WHERE id=$1 FOR UPDATE",
          [d.direito],
        )
      ).rows[0].dados;
      const ocupado = (
        await c.query(
          "SELECT coalesce(sum((dados->>'quantidade')::numeric),0) n FROM gov_processos WHERE tipo='pacote' AND dados->>'direito'=$1 AND estado IN('reservado','vendido','entregue')",
          [d.direito],
        )
      ).rows[0].n;
      exigir(
        d.validade >= hoje() &&
          (!b.lote || +d.quantidade === 1) &&
          d["opcao" + d.escolha] &&
          disponivel(
            cent(b.quantidade),
            cent(ocupado),
            cent(d.quantidade),
            b.exclusivo === "sim",
          ),
        "Opção indisponível, vencida ou exclusiva.",
      );
    }
    if (a === "vendido") {
      const k = (
        await c.query(
          "SELECT valor_total FROM jur_contratos WHERE id=$1 AND status IN ('assinado','vigente') FOR UPDATE",
          [d.contrato],
        )
      ).rows[0];
      const item = (
        await c.query("SELECT dados FROM gov_processos WHERE id=$1", [
          d.direito,
        ])
      ).rows[0]?.dados;
      if (item?.lote) {
        exigir(
          k &&
            cent(k.valor_total) === cent(d["preco" + d.escolha]) &&
            +k.valor_total > 0,
          "Confira o valor contratado para a unidade.",
        );
        exigir(
          !(
            await c.query(
              "SELECT 1 FROM gov_processos WHERE tipo='pacote' AND estado IN ('vendido','entregue') AND dados->>'contrato'=$1",
              [d.contrato],
            )
          ).rowCount,
          "Contrato já vinculado. Não replique seu valor em outra unidade.",
        );
      }
      exigir(
        (
          await c.query(
            "SELECT 1 FROM com_oportunidades o JOIN com_propostas p ON p.oportunidade_id=o.id WHERE o.id=$1 AND o.contrato_id=$2 AND p.valor=$3 AND p.status='aceita'",
            [d.oportunidade, d.contrato, d["preco" + d.escolha]],
          )
        ).rowCount,
        "Confira proposta aceita e contrato no CRM.",
      );
    }
  },
};
export function saldoPermuta(bruto: number, moeda: number, recebido: number) {
  exigir(
    moeda >= 0 && bruto > moeda && recebido >= 0 && recebido <= bruto - moeda,
    "Valor excede a parcela em bens.",
  );
  return bruto - moeda - recebido;
}
export const permuta: Modelo = {
  nome: "Permutas",
  grupo: 17,
  leitura,
  rota: "/comercial",
  texto:
    "O recebimento de produtos pertence à entrega de Compras. A parcela em dinheiro só entra pelo Financeiro. Compensação exige decisão contábil separada.",
  passos: [
    p(
      "",
      "aberta",
      "Registrar permuta",
      fin,
      "objeto:Itens e quantidade|direito:Direito:direito|oportunidade:Oportunidade:oportunidade|contrato:Contrato:contrato|fonte:Fonte:fonte|bruto:Valor bruto:number|dinheiro:Parte monetária:number|competencia:Competência:date|base:Base de avaliação e cronograma|parecer:Parecer contábil:file",
    ),
    p(
      "aberta,parcial",
      "parcial",
      "Vincular entrega conferida",
      fin,
      "recebimento:Entrega:recebimento|entrega:Parcela não monetária validada:number|prova:Aceite:file",
    ),
    p(
      "parcial",
      "cumprida",
      "Conferir obrigação em bens",
      pre,
      "parecerFinal:Autorização documentada",
      true,
    ),
  ],
  async validar({ c, id, d, acao: a }) {
    const o = (
      await c.query(
        "SELECT o.parceiro_id FROM com_oportunidades o JOIN jur_contratos k ON k.id=o.contrato_id WHERE o.id=$1 AND k.id=$2 AND k.valor_total=$3",
        [d.oportunidade, d.contrato, d.bruto],
      )
    ).rows[0];
    exigir(o, "Contratação divergente.");
    if (a === "aberta") {
      const item = (
        await c.query(
          "SELECT dados FROM gov_processos WHERE id=$1 FOR UPDATE",
          [d.direito],
        )
      ).rows[0]?.dados;
      if (item?.lote) {
        exigir(
          (
            await c.query(
              "SELECT 1 FROM gov_processos WHERE tipo='pacote' AND estado IN ('vendido','entregue') AND dados->>'contrato'=$1 AND dados->>'direito'=$2 AND dados->>'oportunidade'=$3",
              [d.contrato, d.direito, d.oportunidade],
            )
          ).rowCount,
          "Confirme a venda dessa unidade com o contrato e oportunidade correspondentes.",
        );
        exigir(
          !(
            await c.query(
              "SELECT 1 FROM gov_processos WHERE tipo='permuta' AND dados->>'contrato'=$1 AND id<>$2",
              [d.contrato, id],
            )
          ).rowCount,
          "Permuta já cadastrada para o contrato.",
        );
        exigir(
          cent(d.dinheiro) * 10 >= cent(d.bruto) * 4,
          "A permuta Onda Azul é limitada a 60% do contrato.",
        );
      }
    }
    if (a === "parcial") {
      exigir(
        (
          await c.query(
            "SELECT 1 FROM cmp_recebimentos r JOIN cmp_pedidos p ON p.id=r.pedido_id JOIN fin_documentos_fiscais f ON f.id=r.documento_fiscal_id WHERE r.id=$1 AND r.status='confirmado' AND p.fornecedor_id=$2 AND f.estado IN('conferido','fechado') AND f.valor_total>=$3 FOR SHARE OF r",
            [d.recebimento, o.parceiro_id, d.entrega],
          )
        ).rowCount,
        "Confira fornecedor, entrega e nota.",
      );
      await c.query("INSERT INTO com_permutas VALUES($1,$2,$3)", [
        id,
        d.recebimento,
        d.entrega,
      ]);
    }
    const total = (
      await c.query(
        "SELECT coalesce(sum(a.valor),0) n FROM com_permutas a JOIN cmp_recebimentos r ON r.id=a.recebimento WHERE a.processo=$1 AND r.status='confirmado'",
        [id],
      )
    ).rows[0].n;
    d.saldo = (
      saldoPermuta(cent(d.bruto), cent(d.dinheiro), cent(total)) / 100
    ).toFixed(2);
    exigir(a !== "cumprida" || +d.saldo === 0, "Entrega parcial.");
  },
};
export function lerVendas(csv: string) {
  const [cab, ...linhas] = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  exigir(
    cab === "ticket;tipo;data;bruto;taxa;repasse" &&
      linhas.length > 0 &&
      linhas.length <= 500,
    "Confira cabeçalho e até 500 registros.",
  );
  const usados = new Set<string>();
  return linhas.map((l) => {
    const [ticket, tipo, dia, ...v] = l.split(";");
    exigir(
      /^[A-Za-z0-9_-]{1,64}$/.test(ticket) &&
        ["venda", "devolucao"].includes(tipo) &&
        z.iso.date().safeParse(dia).success &&
        dia <= hoje() &&
        v.length === 3 &&
        v.every((n) => /^\d{1,9}([,.]\d{1,2})?$/.test(n)) &&
        !usados.has(tipo + ticket),
      "Confira ticket, data, valores ou duplicidade.",
    );
    usados.add(tipo + ticket);
    const [bruto, taxa, repasse] = v.map((n) => cent(n.replace(",", ".")));
    exigir(bruto > 0 && repasse + taxa <= bruto, "Repasse sem lastro.");
    return { ticket, tipo, dia, bruto, taxa, repasse };
  });
}
export const loja: Modelo = {
  nome: "CRAC Store e bilheteria",
  grupo: 17,
  leitura,
  texto:
    "Importe CSV UTF-8 com cabeçalho ticket;tipo;data;bruto;taxa;repasse. Use venda ou devolucao. A prévia não movimenta estoque, caixa ou receita.",
  passos: [
    p(
      "",
      "prévia",
      "Conferir lote",
      com,
      "objeto:Lote|origem:Origem:=Store,Bilheteria,Sócio|centro:Centro:centro|jogo:Partida:jogo:?|csv:Arquivo CSV:csv|prova:Relatório oficial:file",
    ),
    p(
      "prévia",
      "conferido",
      "Registrar conferência",
      fin,
      "parecer:Critério contábil e conciliação",
      true,
    ),
  ],
  async validar({ c, e, d, id, acao: a }) {
    if (a === "prévia") {
      const linhas = lerVendas(d.csv);
      d.hash = sha(JSON.stringify(linhas));
      await c.query("INSERT INTO com_lotes VALUES($1,$2,$3,$4)", [
        id,
        e,
        d.origem,
        d.hash,
      ]);
      for (const r of linhas) {
        if (r.tipo === "devolucao")
          exigir(
            (
              await c.query(
                "SELECT 1 FROM com_transacoes WHERE entidade=$1 AND origem=$2 AND ticket=$3 AND tipo='venda' AND bruto>=$4 AND data<=$5",
                [e, d.origem, r.ticket, r.bruto / 100, r.dia],
              )
            ).rowCount,
            "Devolução sem venda comprovada.",
          );
        await c.query(
          "INSERT INTO com_transacoes VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [
            id,
            e,
            d.origem,
            r.ticket,
            r.tipo,
            r.dia,
            r.bruto / 100,
            r.taxa / 100,
            r.repasse / 100,
          ],
        );
      }
      d.repasse = (
        linhas.reduce(
          (s, x) => s + (x.tipo === "venda" ? 1 : -1) * x.repasse,
          0,
        ) / 100
      ).toFixed(2);
      delete d.csv;
    }
  },
};
