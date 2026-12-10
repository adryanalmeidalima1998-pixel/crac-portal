import { Text, View } from "@react-pdf/renderer";
import { C, Documento, Pagina, Secao, Tabela, Titulo, s } from "./kit";
import type { Requisicao } from "../compras/requisicoes";
import { PRIORIDADES, STATUS } from "@/lib/compras/requisicoes";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const q = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const d = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "-");
const ACAO: Record<string, string> = {
  criar: "Criou", editar: "Alterou", enviar: "Enviou", aprovar: "Aprovou", devolver: "Devolveu", recusar: "Recusou", cancelar: "Cancelou",
  anexar: "Anexou", remover_anexo: "Removeu anexo", entrega: "Entrega do almoxarifado", concluir: "Concluída",
};

function Campo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={{ width: "25%", marginBottom: 8, paddingRight: 6 }}>
      <Text style={{ fontSize: 6.5, color: C.cinza, textTransform: "uppercase", letterSpacing: 0.6 }}>{rotulo}</Text>
      <Text style={{ fontSize: 8.5, fontWeight: 700, marginTop: 1 }}>{valor}</Text>
    </View>
  );
}

/** Documento numerado da requisição de compra (A4). */
export function RequisicaoPdf({ r, gerado }: { r: Requisicao; gerado: string }) {
  return (
    <Documento titulo={`Requisição ${r.numero}`}>
      <Pagina relatorio="Requisição de compra" periodo={`${r.numero} · ${r.entidade}`} gerado={gerado}>
        <Titulo kicker={`${STATUS[r.status].nome} · prioridade ${PRIORIDADES[r.prioridade].toLowerCase()}`}>{r.numero}</Titulo>
        <Secao titulo="Solicitação">
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <Campo rotulo="Solicitante" valor={r.solicitante} />
            <Campo rotulo="Área" valor={r.area} />
            <Campo rotulo="Necessidade" valor={d(r.data_necessidade)} />
            <Campo rotulo="Entidade" valor={r.entidade} />
            <Campo rotulo="Criada em" valor={r.criado_em} />
            <Campo rotulo="Enviada em" valor={r.enviada_em ?? "-"} />
            <Campo rotulo="Decisão" valor={r.aprovador ? `${r.aprovador} · ${r.decidida_em}` : "-"} />
            <Campo rotulo="A comprar (estimado)" valor={brl(r.valor)} />
          </View>
          <Text style={{ fontSize: 8.5, marginTop: 4 }}>{r.justificativa}</Text>
        </Secao>
        <View style={[s.card, { marginBottom: 10 }]}>
          <Text style={[s.h2, { marginBottom: 8 }]}>Itens</Text>
          <Tabela
            colunas={[
              { titulo: "#", largura: 0.3, valor: (i) => String(i.ordem) },
              { titulo: "Item", largura: 2.6, valor: (i) => `${i.codigo ? i.codigo + " · " : ""}${i.descricao}${i.justificativa ? "\n" + i.justificativa : ""}` },
              { titulo: "Centro", largura: 1.3, valor: (i) => i.centro },
              { titulo: "Qtd.", num: true, valor: (i) => `${q(i.quantidade)} ${i.unidade}` },
              { titulo: "Almoxarifado", largura: 1.3, valor: (i) => (i.qtd_estoque > 0 ? `${q(i.qtd_estoque)} · ${i.local}` : "-") },
              { titulo: "Compra", num: true, valor: (i) => (i.qtd_compra > 0 ? q(i.qtd_compra) : "-") },
              { titulo: "Unit. estim.", num: true, valor: (i) => (i.valor_unitario_estimado != null ? brl(i.valor_unitario_estimado) : "-") },
              { titulo: "Total compra", num: true, valor: (i) => (i.qtd_compra > 0 && i.valor_unitario_estimado ? brl(Math.round(i.qtd_compra * i.valor_unitario_estimado * 100) / 100) : "-") },
            ]}
            linhas={r.itens}
            total={["", "Total estimado a comprar", "", "", "", "", "", brl(r.valor)]}
          />
        </View>
        <View style={[s.card, { marginBottom: 10 }]} wrap={false}>
          <Text style={[s.h2, { marginBottom: 8 }]}>Histórico</Text>
          {r.historico.map((h, i) => (
            <Text key={i} style={{ fontSize: 7.5, marginBottom: 3 }}>
              {h.quando} · {ACAO[h.acao] ?? h.acao} · {h.usuario ?? "-"}{h.motivo ? ` · Motivo: ${h.motivo}` : ""}
            </Text>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 24, marginTop: 28 }} wrap={false}>
          {["Solicitante", "Aprovação", "Compras / Almoxarifado"].map((x) => (
            <View key={x} style={{ flex: 1, borderTopWidth: 0.7, borderTopColor: C.tinta, paddingTop: 4 }}>
              <Text style={{ fontSize: 7, color: C.cinza, textAlign: "center" }}>{x}</Text>
            </View>
          ))}
        </View>
      </Pagina>
    </Documento>
  );
}
