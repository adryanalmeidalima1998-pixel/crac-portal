import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { DecisaoPedido, EnvioPedido } from "@/components/pedido-acoes";
import { data, moeda } from "@/lib/format";
import { RECEBIMENTO, STATUS_PEDIDO } from "@/lib/compras/pedidos";
import { exigirArea } from "@/server/auth";
import { obterPedido } from "@/server/compras/pedidos";
import { recebimentosDoPedido } from "@/server/compras/recebimentos";
import { EstornoRecebimento } from "@/components/estoque-movimento-forms";
import { permite } from "@/lib/permissoes";

export const metadata = { title: "Pedido de compra" };

const ACAO: Record<string, string> = {
  criar: "Criou o rascunho", editar: "Alterou", enviar_aprovacao: "Enviou para aprovação", aprovar: "Aprovou", devolver: "Devolveu para ajustes", recusar: "Recusou",
  cancelar: "Cancelou", enviar_fornecedor: "Enviou ao fornecedor", reenviar_fornecedor: "Reenviou ao fornecedor",
  receber: "Registrou recebimento", aceite_servico: "Registrou aceite do serviço", estornar_recebimento: "Estornou recebimento",
};
const OK: Record<string, string> = {
  salvo: "Rascunho salvo.", enviar_aprovacao: "Pedido enviado para aprovação.", aprovar: "Pedido aprovado: é um compromisso de compra.", devolver: "Pedido devolvido a Compras.",
  recusar: "Pedido recusado.", cancelar: "Pedido cancelado. O saldo voltou para as requisições.", envio: "Envio ao fornecedor registrado.",
  repetido: "Essa confirmação já tinha sido registrada. Nada foi gravado de novo.",
  recebido: "Recebimento registrado.", estorno_recebimento: "Recebimento estornado.",
};
const MEIO: Record<string, string> = { email: "E-mail", whatsapp: "WhatsApp", portal: "Portal do fornecedor", impresso: "Impresso / em mãos", outro: "Outro" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const unit = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const doc = (d: string | null) => !d ? null : d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

export default async function PedidoPagina({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string; rec?: string; titulo?: string; titulo_nota?: string; titulo_pendente?: string }> }) {
  const u = await exigirArea("compras");
  const p = await obterPedido(u, (await params).id);
  if (!p) notFound();
  const sp = await searchParams;
  const decide = p.pode.aprovar;
  const autor = p.criado_por === u.id;
  const semAlcada = p.status === "aguardando_aprovacao" && !decide && !autor ? p.motivo_bloqueio.aprovar : null;
  const recs = await recebimentosDoPedido(p.id);
  const aReceber = (p.status === "aprovado" || p.status === "enviado") && p.status_recebimento !== "recebido";
  const podeReceber = aReceber && (p.natureza === "servico" ? permite(u.perfil, "cmp.pedidos", "receber") : permite(u.perfil, "est.estoque", "receber"));
  const podeEstornarRec = permite(u.perfil, "cmp.pedidos", "estornar");
  const reqs = [...new Map(p.itens.filter((i) => i.requisicao_id).map((i) => [i.requisicao_id!, i.requisicao!])).entries()];

  return (
    <>
      <PageHead titulo={p.numero} kicker={`Pedido de compra · ${p.entidade}`}>
        {podeReceber && <Link className="btn" href={`/compras/pedidos/${p.id}/receber`}>{p.natureza === "servico" ? "Registrar aceite" : "Registrar recebimento"}</Link>}
        <a className="btn btn-ghost" href={`/api/pdf/pedido/${p.id}`} target="_blank" rel="noopener">PDF</a>
        <a className="btn btn-ghost" href={`/api/pdf/pedido/${p.id}?baixar=1`}>Baixar PDF</a>
        <Link className="btn btn-ghost" href="/compras/pedidos">Voltar</Link>
      </PageHead>
      {sp.ok && OK[sp.ok] && (
        <p className={`alert ${sp.ok === "repetido" ? "alert-info" : "alert-success"}`} role="status" style={{ marginBottom: 14 }}>
          {OK[sp.ok]}{sp.rec ? ` ${sp.rec}.` : ""}{sp.titulo ? ` Título a pagar ${sp.titulo} gerado pela nota.` : sp.titulo_nota ? ` Mesma nota do título ${sp.titulo_nota}: nenhum título novo.` : sp.titulo_pendente ? " O título desta nota fica pendente até a integração financeira ser liberada." : ""}
        </p>
      )}
      {sp.erro && <p className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>O rascunho foi salvo, mas não foi para aprovação: {sp.erro}</p>}
      {decide && <p className="alert alert-info" style={{ marginBottom: 14 }}>Este pedido está na sua alçada e aguarda a sua decisão.</p>}
      {semAlcada && <p className="alert alert-info" style={{ marginBottom: 14 }}>Consulta: {semAlcada}</p>}
      {p.status === "devolvido" && p.pode.editar && <p className="alert alert-error" style={{ marginBottom: 14 }}>Devolvido para ajustes: veja o motivo no histórico.</p>}

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2>{p.fornecedor}</h2>
          <span style={{ display: "flex", gap: 6 }}>
            <span className={`badge ${STATUS_PEDIDO[p.status].badge}`}>{STATUS_PEDIDO[p.status].nome}</span>
            <span className={`badge ${RECEBIMENTO[p.status_recebimento].badge}`}>{RECEBIMENTO[p.status_recebimento].nome}</span>
          </span>
        </div>
        <p className="small muted" style={{ marginBottom: 12 }}>
          {[doc(p.fornecedor_documento), p.fornecedor_email, p.fornecedor_telefone, p.fornecedor_cidade].filter(Boolean).join(" · ") || "Cadastro do fornecedor sem documento e contato."}
        </p>
        <dl className="titulo-cab">
          <div><dt>Origem</dt><dd>{p.origem === "direto" ? "Pedido direto" : reqs.map(([id, n], k) => <span key={id}>{k ? ", " : ""}<Link href={`/compras/requisicoes/${id}`}>{n}</Link></span>)}</dd></div>
          <div><dt>Natureza</dt><dd>{p.natureza === "servico" ? "Serviço (aceite)" : "Material"}</dd></div>
          <div><dt>Data</dt><dd>{data(p.data_pedido)}</dd></div>
          <div><dt>Prazo de entrega</dt><dd>{p.prazo_entrega ? data(p.prazo_entrega) : "-"}</dd></div>
          <div><dt>Pagamento</dt><dd>{p.condicao_pagamento}</dd></div>
          <div><dt>Total</dt><dd>{moeda(p.total)}</dd></div>
          <div><dt>Próxima ação</dt><dd>{decide ? "Você (aprovar)" : p.proxima}</dd></div>
          <div><dt>Montado por</dt><dd>{p.criador}{autor ? " (você)" : ""}</dd></div>
          <div><dt>Decisão</dt><dd>{p.aprovador ? `${p.aprovador} em ${p.decidido_em}` : "-"}</dd></div>
        </dl>
        {p.justificativa_direto && <p className="small" style={{ marginTop: 10 }}><strong>Justificativa do pedido direto:</strong> {p.justificativa_direto}</p>}
        {p.observacao && <p className="small" style={{ marginTop: 6 }}><strong>Observação:</strong> {p.observacao}</p>}
      </div>

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Itens</h2><span className="card-note">{p.itens.length} item(ns)</span></div>
        <table>
          <thead><tr><th>#</th><th>Item</th><th>Origem</th><th>Centro de custo</th><th className="num">Pedida</th><th className="num">Recebida</th><th className="num">Saldo</th><th className="num">Unitário</th><th className="num">Desconto</th><th className="num">Total</th></tr></thead>
          <tbody>
            {p.itens.map((i) => (
              <tr key={i.id}>
                <td>{i.ordem}</td>
                <td className="ellipsis">{i.codigo && <span className="small muted">{i.codigo} · </span>}{i.descricao}</td>
                <td className="small">{i.requisicao ? <Link href={`/compras/requisicoes/${i.requisicao_id}`}>{i.requisicao} item {i.requisicao_ordem}</Link> : "Direto"}</td>
                <td className="small">{i.rateio.map((r) => <div key={r.centro_custo_id}>{r.centro}{i.rateio.length > 1 ? ` · ${r.percentual.toLocaleString("pt-BR")}% · ${moeda(r.valor)}` : ""}</div>)}</td>
                <td className="num">{qbr(i.quantidade)} {i.unidade}</td>
                <td className="num">{i.qtd_recebida ? qbr(i.qtd_recebida) : "-"}</td>
                <td className={`num ${i.quantidade - i.qtd_recebida > 0 ? "" : "muted"}`}>{qbr(Math.max(0, Math.round((i.quantidade - i.qtd_recebida) * 1000) / 1000))}</td>
                <td className="num">{unit(i.valor_unitario)}</td>
                <td className="num">{i.desconto ? moeda(i.desconto) : "-"}</td>
                <td className="num">{moeda(i.valor_liquido)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={9}>Subtotal</td><td className="num">{moeda(p.subtotal)}</td></tr>
            {p.desconto_itens + p.desconto_geral > 0 && <tr><td colSpan={9}>Descontos (itens {moeda(p.desconto_itens)} + geral {moeda(p.desconto_geral)})</td><td className="num">- {moeda(p.desconto_itens + p.desconto_geral)}</td></tr>}
            {p.frete > 0 && <tr><td colSpan={9}>Frete</td><td className="num">{moeda(p.frete)}</td></tr>}
            <tr><td colSpan={9}><strong>Total do pedido</strong></td><td className="num"><strong>{moeda(p.total)}</strong></td></tr>
          </tfoot>
        </table>
      </div>

      <div className="card stack" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>{p.natureza === "servico" ? "Aceites do serviço" : "Recebimentos"}</h2><span className="card-note">{p.natureza === "servico" ? "Serviço: sem entrada no estoque" : `${recs.filter((r) => r.status === "confirmado").length} entrega(s)`}</span></div>
        {recs.length === 0 ? <p className="small muted">Nada recebido ainda.</p> : recs.map((r) => (
          <div key={r.id} className="req-item" style={{ opacity: r.status === "estornado" ? 0.65 : 1 }}>
            <div className="toolbar" style={{ justifyContent: "space-between" }}>
              <span><strong>{r.numero}</strong> · {data(r.data_recebimento)} · {r.usuario ?? "-"} {r.status === "estornado" && <span className="badge badge-alerta">Estornado</span>}</span>
              <span className="small">
                {r.documento ?? "Sem documento"}{r.documento_valor != null ? ` · ${moeda(r.documento_valor)}` : ""} · {r.titulo_id ? <Link href={`/financeiro/titulos/${r.titulo_id}`}>título {r.titulo}</Link>
                  : r.titulo_situacao === "pendente" ? <span className="badge badge-atencao">Título pendente</span> : "sem título"}
              </span>
            </div>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {r.itens.map((x, k) => (
                <li key={k}>Item {x.ordem} · {qbr(x.quantidade)} {x.unidade}{x.local ? ` · ${x.local}` : p.natureza === "servico" ? " · aceite" : " · consumo direto"}
                  {x.lote ? ` · lote ${x.lote}` : ""}{x.validade ? ` · validade ${data(x.validade)}` : ""}
                  {x.movimento_id && <> · <Link href={`/estoque/movimentos/${x.movimento_id}`}>{x.movimento}</Link></>}</li>
              ))}
            </ul>
            {r.status === "estornado" && <p className="small">Estorno: {r.motivo_estorno}</p>}
            {r.status === "confirmado" && podeEstornarRec && (
              <details className="acao"><summary className="btn btn-ghost btn-sm">Estornar este recebimento</summary><EstornoRecebimento id={r.id} pedidoId={p.id} /></details>
            )}
          </div>
        ))}
      </div>

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Cotação</h2><span className="card-note">{p.cotacoes.length ? `${p.cotacoes.length} proposta(s)` : "Sem cotação registrada"}</span></div>
        {p.cotacoes.length > 0 && (
          <table>
            <thead><tr><th>Fornecedor</th><th className="num">Valor</th><th className="num">Prazo</th><th>Condição</th><th>Validade</th><th></th></tr></thead>
            <tbody>
              {p.cotacoes.map((c) => (
                <tr key={c.fornecedor_id}>
                  <td>{c.fornecedor}{c.observacao && <div className="small muted">{c.observacao}</div>}</td>
                  <td className="num">{moeda(c.valor_total)}</td>
                  <td className="num">{c.prazo_entrega_dias != null ? `${c.prazo_entrega_dias} dias` : "-"}</td>
                  <td className="small">{c.condicao_pagamento ?? "-"}</td>
                  <td>{c.validade ? data(c.validade) : "-"}</td>
                  <td>{c.escolhida && <span className="badge badge-ok">Escolhida</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {p.cotacao_justificativa && <p className="small" style={{ marginTop: 8 }}><strong>Justificativa da escolha:</strong> {p.cotacao_justificativa}</p>}
      </div>

      {(p.pode.editar || p.pode.enviar_aprovacao || decide || p.pode.cancelar || p.pode.marcar_envio) && (
        <div className="card stack" style={{ marginBottom: 14 }}>
          <h2>{decide ? "Sua decisão" : "Ações"}</h2>
          <div className="grid grid-2">
            {p.pode.editar && <div><Link className="btn btn-ghost" href={`/compras/pedidos/${p.id}/editar`}>Ajustar pedido</Link></div>}
            {p.pode.enviar_aprovacao && <details className="acao"><summary className="btn">Enviar para aprovação</summary><DecisaoPedido id={p.id} acao="enviar_aprovacao" chave={randomUUID()} /></details>}
            {decide && <details className="acao" open><summary className="btn">Aprovar</summary><DecisaoPedido id={p.id} acao="aprovar" chave={randomUUID()} /></details>}
            {p.pode.devolver && <details className="acao"><summary className="btn btn-ghost">Devolver para ajustes</summary><DecisaoPedido id={p.id} acao="devolver" chave={randomUUID()} /></details>}
            {p.pode.recusar && <details className="acao"><summary className="btn btn-danger">Recusar</summary><DecisaoPedido id={p.id} acao="recusar" chave={randomUUID()} perigo /></details>}
            {p.pode.marcar_envio && (
              <details className="acao" open={p.status === "aprovado"}><summary className="btn">{p.status === "aprovado" ? "Marcar envio ao fornecedor" : "Registrar reenvio"}</summary>
                <EnvioPedido id={p.id} chave={randomUUID()} sugestao={p.fornecedor_email ?? p.fornecedor_telefone} />
              </details>
            )}
            {p.pode.cancelar && <details className="acao"><summary className="btn btn-danger">Cancelar pedido</summary><DecisaoPedido id={p.id} acao="cancelar" chave={randomUUID()} perigo /></details>}
          </div>
          {decide && <p className="small muted">Aprovado, o pedido vira compromisso de compra. A conta a pagar só nasce no recebimento, pela nota fiscal.</p>}
        </div>
      )}

      <div className="grid grid-2">
        <div className="card stack">
          <h2>Envios ao fornecedor</h2>
          {p.envios.length === 0 ? <p className="small muted">Ainda não enviado.</p> : (
            <ol className="historico">
              {p.envios.map((e, k) => <li key={k}><strong>{MEIO[e.meio]}</strong>{e.destinatario ? ` para ${e.destinatario}` : ""} <span className="small muted">por {e.usuario ?? "-"} em {e.quando}</span>{e.observacao && <div className="small">{e.observacao}</div>}</li>)}
            </ol>
          )}
        </div>
        <div className="card stack">
          <h2>Histórico</h2>
          <ol className="historico">
            {p.historico.map((h, k) => (
              <li key={k}>
                <strong>{ACAO[h.acao] ?? h.acao}</strong> <span className="small muted">por {h.usuario ?? "-"} em {h.quando}</span>
                {h.motivo && <div className="small">{h.acao === "aprovar" ? "Observação" : "Motivo"}: {h.motivo}</div>}
                {typeof h.detalhes.recebimento === "string" && <div className="small">{h.detalhes.recebimento}{h.detalhes.documento ? ` · ${String(h.detalhes.documento)}` : ""}{h.detalhes.titulo ? ` · título ${String(h.detalhes.titulo)}` : ""}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
