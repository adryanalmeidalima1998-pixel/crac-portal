import { Text, View } from "@react-pdf/renderer";
import { C, Documento, Pagina, Secao, Tabela, Titulo, s } from "./kit";
import type { Pedido } from "../compras/pedidos";
import { RECEBIMENTO, STATUS_PEDIDO } from "@/lib/compras/pedidos";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const unit = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const q = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const d = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "-");
const doc = (x: string | null) => !x ? "-" : x.length === 14 ? x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

function Campo({ rotulo, valor, largura = "25%" }: { rotulo: string; valor: string; largura?: string }) {
  return (
    <View style={{ width: largura, marginBottom: 8, paddingRight: 6 }}>
      <Text style={{ fontSize: 6.5, color: C.cinza, textTransform: "uppercase", letterSpacing: 0.6 }}>{rotulo}</Text>
      <Text style={{ fontSize: 8.5, fontWeight: 700, marginTop: 1 }}>{valor}</Text>
    </View>
  );
}

/**
 * Pedido de compra (A4), para enviar ao fornecedor. Fora de aprovado/enviado, sai marcado como sem validade.
 * Não leva cotações de outros fornecedores nem o histórico interno (ficam na tela do pedido).
 */
export function PedidoPdf({ p, gerado }: { p: Pedido; gerado: string }) {
  const valido = p.status === "aprovado" || p.status === "enviado";
  const reqs = [...new Set(p.itens.map((i) => i.requisicao).filter(Boolean))];
  return (
    <Documento titulo={`Pedido de compra ${p.numero}`}>
      <Pagina relatorio="Pedido de compra" periodo={`${p.numero} · ${p.entidade}`} gerado={gerado} selo={valido ? "Pedido aprovado" : "Sem validade"}>
        <Titulo kicker={`${STATUS_PEDIDO[p.status].nome} · ${RECEBIMENTO[p.status_recebimento].nome.toLowerCase()}`}>{p.numero}</Titulo>
        {!valido && (
          <View style={{ backgroundColor: "#fdecea", borderRadius: 6, padding: 8, marginBottom: 10 }}>
            <Text style={{ fontSize: 9, fontWeight: 700, color: C.vermelho }}>
              {p.status === "cancelado" || p.status === "recusado" ? `PEDIDO ${p.status.toUpperCase()}: SEM VALOR DE COMPRA` : "DOCUMENTO SEM APROVAÇÃO: NÃO VALE COMO PEDIDO AO FORNECEDOR"}
            </Text>
          </View>
        )}
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 10 }}>
          <View style={[s.card, { flex: 1 }]}>
            <Text style={[s.h2, { marginBottom: 6 }]}>Comprador</Text>
            <Text style={{ fontSize: 9, fontWeight: 700 }}>{p.entidade}</Text>
            <Text style={{ fontSize: 8 }}>CNPJ: {p.entidade_cnpj ? doc(p.entidade_cnpj) : "a informar"}</Text>
          </View>
          <View style={[s.card, { flex: 1 }]}>
            <Text style={[s.h2, { marginBottom: 6 }]}>Fornecedor</Text>
            <Text style={{ fontSize: 9, fontWeight: 700 }}>{p.fornecedor}</Text>
            <Text style={{ fontSize: 8 }}>CNPJ/CPF: {doc(p.fornecedor_documento)}</Text>
            <Text style={{ fontSize: 8 }}>{[p.fornecedor_email, p.fornecedor_telefone, p.fornecedor_cidade].filter(Boolean).join(" · ") || "-"}</Text>
          </View>
        </View>
        <Secao titulo="Condições">
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <Campo rotulo="Data do pedido" valor={d(p.data_pedido)} />
            <Campo rotulo="Prazo de entrega" valor={d(p.prazo_entrega)} />
            <Campo rotulo="Pagamento" valor={p.condicao_pagamento} largura="50%" />
            <Campo rotulo="Origem" valor={p.origem === "direto" ? "Pedido direto" : `Requisição ${reqs.join(", ")}`} largura="50%" />
            <Campo rotulo="Aprovação" valor={p.aprovador ? `${p.aprovador} · ${p.decidido_em}` : "-"} />
            <Campo rotulo="Montado por" valor={p.criador} />
          </View>
          {p.justificativa_direto && <Text style={{ fontSize: 8 }}>Justificativa do pedido direto: {p.justificativa_direto}</Text>}
          {p.observacao && <Text style={{ fontSize: 8.5, marginTop: 4 }}>Observação: {p.observacao}</Text>}
        </Secao>
        <View style={[s.card, { marginBottom: 10 }]}>
          <Text style={[s.h2, { marginBottom: 8 }]}>Itens</Text>
          <Tabela
            colunas={[
              { titulo: "#", largura: 0.3, valor: (i) => String(i.ordem) },
              { titulo: "Item", largura: 2.6, valor: (i) => `${i.codigo ? i.codigo + " · " : ""}${i.descricao}` },
              { titulo: "Origem", largura: 1.1, valor: (i) => (i.requisicao ? `${i.requisicao} item ${i.requisicao_ordem}` : "Direto") },
              { titulo: "Centro de custo", largura: 1.4, valor: (i) => i.rateio.map((r) => (i.rateio.length > 1 ? `${r.centro} ${r.percentual.toLocaleString("pt-BR")}%` : r.centro)).join("\n") },
              { titulo: "Qtd.", num: true, valor: (i) => `${q(i.quantidade)} ${i.unidade}` },
              { titulo: "Unitário", num: true, valor: (i) => unit(i.valor_unitario) },
              { titulo: "Desconto", num: true, valor: (i) => (i.desconto ? brl(i.desconto) : "-") },
              { titulo: "Total", num: true, valor: (i) => brl(i.valor_liquido) },
            ]}
            linhas={p.itens}
          />
          <View style={{ alignSelf: "flex-end", width: 210, marginTop: 8 }}>
            {[
              ["Subtotal", brl(p.subtotal)],
              ...(p.desconto_itens ? [["Desconto nos itens", `- ${brl(p.desconto_itens)}`]] : []),
              ...(p.desconto_geral ? [["Desconto geral", `- ${brl(p.desconto_geral)}`]] : []),
              ...(p.frete ? [["Frete", brl(p.frete)]] : []),
            ].map(([k, v]) => (
              <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 2 }}>
                <Text style={{ fontSize: 8 }}>{k}</Text><Text style={{ fontSize: 8 }}>{v}</Text>
              </View>
            ))}
            <View style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.8, borderTopColor: C.tinta, paddingTop: 3 }}>
              <Text style={{ fontSize: 9.5, fontWeight: 700 }}>Total do pedido</Text><Text style={{ fontSize: 9.5, fontWeight: 700 }}>{brl(p.total)}</Text>
            </View>
          </View>
        </View>
        <Text style={{ fontSize: 7, color: C.cinza, marginTop: 6 }}>
          Mencione o número {p.numero} na nota fiscal. A entrega será conferida pelo almoxarifado contra este pedido.
        </Text>
        <View style={{ flexDirection: "row", gap: 24, marginTop: 24 }} wrap={false}>
          {["Compras", "Aprovação", "Fornecedor (ciente)"].map((x) => (
            <View key={x} style={{ flex: 1, borderTopWidth: 0.7, borderTopColor: C.tinta, paddingTop: 4 }}>
              <Text style={{ fontSize: 7, color: C.cinza, textAlign: "center" }}>{x}</Text>
            </View>
          ))}
        </View>
      </Pagina>
    </Documento>
  );
}
