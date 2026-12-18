// Dados sintéticos apenas nos bancos descartáveis dos testes.
import { randomUUID } from "node:crypto";
import { one, query, transaction } from "@/server/db";
import type { Usuario } from "@/server/auth";
import { dvCNPJ } from "@/lib/documentos-fiscais";
import { hojeBR } from "@/lib/periodo";
import { textoDDL } from "@/lib/ddl";
import * as pd from "@/server/compras/pedidos";
import * as rq from "@/server/compras/requisicoes";
import {
  aprovarPolitica,
  registrarProposta,
  ajustar,
  Proposta,
} from "@/server/compras/politica";
import { conferir, Revisao } from "@/server/fiscal/revisao";
export const hoje = () => hojeBR().iso;
export const ddl = textoDDL({
  dias: 15,
  uteis: false,
  feriados: [],
  base: "apresentacao",
});
export function cnpj() {
  const b = String(Math.floor(1e11 + Math.random() * 8e11));
  return b + dvCNPJ(b);
}
export async function pessoa(ent: string, perfil: Usuario["perfil"]) {
  const u = (await one<Usuario>(
    "INSERT INTO usuarios(nome,email,senha_hash,perfil,trocar_senha) VALUES('Teste compras',$1,'x',$2,false) RETURNING *",
    [randomUUID() + "@teste.invalid", perfil],
  ))!;
  await query("INSERT INTO usuario_entidades VALUES($1,$2)", [u.id, ent]);
  return u;
}
export async function fornecedor() {
  return (await one(
    "INSERT INTO parceiros(tipo_pessoa,nome,documento,papeis) VALUES('PJ',$1,$2,'{fornecedor}') RETURNING id",
    ["Teste " + randomUUID(), cnpj()],
  ))!.id as string;
}
export async function arquivo(
  u: Usuario,
  id: string,
  finalidade: string,
  extracao?: object,
) {
  const compra = finalidade.startsWith("cotacao") || finalidade === "excecao";
  return (await one(
    "INSERT INTO fin_dossie(pedido_id,documento_id,finalidade,mime,nome,hash,original,usuario_id,extracao) VALUES($1,$2,$3,'application/pdf','Teste.pdf',$4,'x',$5,$6) RETURNING id",
    [
      compra ? id : null,
      compra ? null : id,
      finalidade,
      randomUUID(),
      u.id,
      extracao,
    ],
  ))!.id;
}
export async function requisitar(d: pd.PedidoEntrada, aprovador: Usuario) {
  const sol = await pessoa(d.entidade_id, "comissao");
  const id = await rq.criarRequisicao(
    sol,
    rq.RequisicaoEntrada.parse({
      entidade_id: d.entidade_id,
      area_id: d.itens[0].rateio[0].centro_custo_id,
      data_necessidade: "2099-03-01",
      prioridade: "alta",
      justificativa: "Solicitação formal de teste",
      chave_envio: randomUUID(),
      itens: d.itens.map((i) => ({
        ...i,
        valor_unitario_estimado: i.valor_unitario,
        centro_custo_id: i.rateio[0].centro_custo_id,
        usar_estoque: false,
      })),
    }),
    true,
  );
  await rq.aprovarRequisicao(aprovador, id, null);
  const l = await query(
    "SELECT id FROM cmp_requisicao_itens WHERE requisicao_id=$1 ORDER BY ordem",
    [id],
  );
  return {
    ...d,
    itens: d.itens.map((i, k) => ({ ...i, requisicao_item_id: l[k].id })),
  };
}
export async function instruir(
  id: string,
  comp: Usuario,
  exec: Usuario,
  n = 3,
) {
  const p = (await one("SELECT * FROM cmp_pedidos WHERE id=$1", [id]))!;
  const pres = await pessoa(p.entidade_id, "presidencia");
  await transaction((c) =>
    aprovarPolitica(c, pres, {
      entidade: p.entidade_id,
      natureza: p.natureza,
      inicio: "2020-01-01",
      fim: "2099-01-01",
      dias: 15,
      uteis: false,
      feriados: [],
      base: "apresentacao",
      propostas: 2,
      referencia: "Teste sintético",
      minimo: 0,
      maximo: 99999999,
      tesoureiro: exec.id,
      delegacao: "Ato fictício de teste",
    }),
  );
  await query("UPDATE parceiros SET documento=$2 WHERE id=$1", [
    p.fornecedor_id,
    cnpj(),
  ]);
  await query("UPDATE entidades SET cnpj=coalesce(cnpj,$2) WHERE id=$1", [
    p.entidade_id,
    cnpj(),
  ]);
  await query(
    "UPDATE cmp_pedidos SET condicao_pagamento=$2,cotacao_justificativa='Entrega em um dia, antes da viagem' WHERE id=$1",
    [id, ddl],
  );
  const ls = await query(
    "SELECT * FROM cmp_pedido_itens WHERE pedido_id=$1 ORDER BY ordem",
    [id],
  );
  for (let k = 0; k < n; k++) {
    const valor = Number(p.total) + (k === 1 && p.total > 1 ? -1 : k);
    const q = (await one(
      `INSERT INTO cmp_cotacoes(pedido_id,fornecedor_id,valor_total,prazo_entrega_dias,condicao_pagamento,validade,escolhida) VALUES($1,$2,$3,$4,$5,'2099-01-01',$6) RETURNING id`,
      [
        id,
        k ? await fornecedor() : p.fornecedor_id,
        valor,
        k + 1,
        ddl,
        k === 0,
      ],
    ))!;
    const evidencia = await arquivo(comp, id, "cotacao:" + q.id);
    const delta =
      valor -
      ls.reduce(
        (s, x) => s + Math.round(+x.quantidade * +x.valor_unitario * 100) / 100,
        0,
      );
    await transaction((c) =>
      registrarProposta(
        c,
        comp,
        q.id,
        Proposta.parse({
          canal: "online",
          link: "https://teste.invalid/cotacao",
          data: hoje(),
          frete: Math.max(0, +delta.toFixed(2)),
          desconto: Math.max(0, -delta.toFixed(2)),
          tributos: "Informados",
          disponibilidade: "Imediata",
          evidencia,
          comunicacao: "E-mail de teste",
          itens: ls.map((i) => ({
            equivalente: i.descricao,
            quantidade: i.quantidade,
            preco: i.valor_unitario,
          })),
        }),
      ),
    );
  }
}
export async function enviar(id: string, comp: Usuario) {
  await pd.marcarEnvio(comp, id, {
    meio: "email",
    destinatario: null,
    observacao: null,
    chave: randomUUID(),
  });
  await transaction((c) =>
    ajustar(c, comp, id, "ciencia", "Ciência fictícia registrada", "", ""),
  );
}
export async function minuta(
  comp: Usuario,
  exec: Usuario,
  d: pd.PedidoEntrada,
) {
  const id = (
    await pd.criarPedido(
      comp,
      d.itens[0].requisicao_item_id ? d : await requisitar(d, exec),
      false,
    )
  ).id;
  await instruir(id, comp, exec);
  await pd.enviarParaAprovacao(comp, id);
  return id;
}
export async function dadosRevisao(doc: string, fin: Usuario, retido = false) {
  const x = (await one(
    "SELECT d.*,a.documento,e.cnpj FROM fin_documentos_fiscais d JOIN parceiros a ON a.id=d.fornecedor_id JOIN entidades e ON e.id=d.entidade_id WHERE d.id=$1",
    [doc],
  ))!;
  await arquivo(fin, doc, "original");
  return Revisao.parse({
    emitente: x.documento,
    tomador: x.cnpj,
    numero: x.numero,
    serie: x.serie,
    competencia: hoje(),
    municipio: x.municipio,
    regime: "teste",
    descricao: "Serviço exemplo",
    bruto: x.valor_total,
    desconto: 0,
    ambigua: false,
    cancelada: false,
    itens: true,
    ateste: "Conferido em teste",
    retencoes: [
      {
        tipo: "Outro",
        situacao: retido ? "retido" : "nao_retido",
        tomador: retido,
        base: x.valor_total,
        aliquota: retido ? 10 : 0,
        valor: retido ? 100 : 0,
        fundamento: "Hipótese fictícia",
        inicio: "2020-01-01",
        fim: "2099-01-01",
        orgao: retido ? await fornecedor() : null,
        guia: retido ? await arquivo(fin, doc, "guia") : null,
        vencimento: "2099-01-01",
      },
    ],
  });
}
export async function revisar(rec: string, fin: Usuario) {
  const doc = (await one(
    "SELECT documento_fiscal_id id FROM cmp_recebimentos WHERE id=$1",
    [rec],
  ))!.id;
  const d = await dadosRevisao(doc, fin);
  return transaction((c) => conferir(c, fin, doc, d));
}
export async function prova(titulo: string, fin: Usuario, conta?: string) {
  const x = (await one(
    `SELECT d.id,d.entidade_id,d.fornecedor_id,a.documento,p.documento favorecido FROM fin_titulos t JOIN fin_documentos_fiscais d ON d.id::text=split_part(t.origem_id,'#',1) JOIN parceiros a ON a.id=d.fornecedor_id JOIN parceiros p ON p.id=t.parceiro_id WHERE t.id=$1`,
    [titulo],
  ))!;
  const pr = (await one(
    `INSERT INTO forn_protocolos(segredo_hash,entidade_id,documento,nome,email,telefone,cidade,perfil,aviso,contato_em,parceiro_id,estado,validade,banco,banco_em,banco_validado_por,banco_ref) VALUES($1,$2,$3,'Teste','a@teste.invalid','0','Teste','{}','teste',now(),$4,'habilitado','2099-01-01','x',now(),$5,'teste') RETURNING id`,
    [randomUUID(), x.entidade_id, x.documento, x.fornecedor_id, fin.id],
  ))!;
  const ar = (await one(
    "INSERT INTO forn_arquivos(protocolo_id,conteudo,mime,hash) VALUES($1,'x','application/pdf',$2) RETURNING id",
    [pr.id, randomUUID()],
  ))!;
  for (const tipo of ["receita", "declaracao"])
    await query(
      "INSERT INTO forn_conferencias(protocolo_id,item,resultado,escopo,fonte,referencia,consultado,validade,arquivo_id,autor) VALUES($1,$2,$3,'teste','teste','teste',current_date,'2099-01-01',$4,$5)",
      [pr.id, tipo, tipo === "receita" ? "ativo" : "regular", ar.id, fin.id],
    );
  return {
    comprovante: await arquivo(fin, x.id, "comprovante"),
    favorecido: x.favorecido,
    forma: "pix",
    conta_id:
      conta ??
      (await one(
        "INSERT INTO contas(nome,entidade_id,ativo,verificada_em,finalidade) VALUES($1,$2,true,now(),'operacional') RETURNING id",
        [randomUUID(), x.entidade_id],
      ))!.id,
  };
}

// Alçada nominal no banco de testes. O Executivo de futebol não opera compras.
export async function delegadoTeste<T extends Usuario>(u:T){
 await query("INSERT INTO cmp_alcadas(nome,usuario_id,valor_maximo) VALUES('Delegação sintética',$1,10000)",[u.id]);
 return u;
}
