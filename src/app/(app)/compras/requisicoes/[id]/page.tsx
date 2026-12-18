import { Acervo } from "@/components/acervo";
import {assinarRequisicao} from "@/server/fiscal/arquivos"
import {Origem} from "@/components/compra-governada"
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { Anexar, Decisao } from "@/components/requisicao-acoes";
import { data, moeda } from "@/lib/format";
import { PRIORIDADES, STATUS, proximaAcao } from "@/lib/compras/requisicoes";
import { exigirArea } from "@/server/auth";
import { obterRequisicao } from "@/server/compras/requisicoes";
import { pedidosDaRequisicao } from "@/server/compras/pedidos";
import { STATUS_PEDIDO } from "@/lib/compras/pedidos";
import { permite } from "@/lib/permissoes";
import { removerAnexoAction } from "@/server/actions/compras";

export const metadata = { title: "Requisição de compra" };

const ACAO: Record<string, string> = {
  criar: "Criou o rascunho", editar: "Alterou", enviar: "Enviou para aprovação", aprovar: "Aprovou", devolver: "Devolveu para ajustes", recusar: "Recusou",
  cancelar: "Cancelou", anexar: "Anexou arquivo", remover_anexo: "Removeu anexo", entrega: "Almoxarifado entregou", concluir: "Requisição concluída", reabrir: "Requisição reaberta",
};
const OK: Record<string, string> = {
  salva: "Rascunho salvo.", enviar: "Requisição enviada para aprovação.", aprovar: "Requisição aprovada.", devolver: "Requisição devolvida ao solicitante.",
  recusar: "Requisição recusada.", cancelar: "Requisição cancelada.",
};
const STATUS_COMPRA: Record<string, string> = { pendente: "A comprar", em_cotacao: "Em pedido (não aprovado)", comprado: "Pedido aprovado", cancelado: "Compra cancelada" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const kb = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

export default async function Requisicao({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const u = await exigirArea("compras");
  const r = await obterRequisicao(u, (await params).id);
  if (!r) notFound();
  const sp = await searchParams;
  const dono = r.solicitante_id === u.id;
  const entregaPendente = r.itens.some((i) => i.reserva_status === "ativa");
  const compraPendente = r.itens.some((i) => i.qtd_compra > 0 && (i.status_compra === "pendente" || i.status_compra === "em_cotacao"));
  const decide = r.pode.aprovar;
  const motivoSemAlcada = r.status === "aguardando_aprovacao" && !dono && !decide ? r.motivo_bloqueio.aprovar : null;
  const totalEstoque = r.itens.reduce((a, i) => a + (i.qtd_estoque > 0 ? 1 : 0), 0);
  const compra = permite(u.perfil, "cmp.pedidos", "incluir");
  const vePedidos = compra || permite(u.perfil, "cmp.pedidos", "ver_todas");
  const pedidos = await pedidosDaRequisicao(r.id);
  const gerar = compra && r.status === "aprovada" && compraPendente;

  return (
    <>
      <PageHead titulo={r.numero} kicker={`Requisição de compra · ${r.entidade}`}>
        <a className="btn btn-ghost" href={`/api/pdf/requisicao/${r.id}`} target="_blank" rel="noopener">PDF</a>
        <a className="btn btn-ghost" href={`/api/pdf/requisicao/${r.id}?baixar=1`}>Baixar PDF</a>
        {gerar && <Link className="btn" href={`/compras/pedidos/novo?requisicao=${r.id}`}>Gerar pedido</Link>}
        <Link className="btn btn-ghost" href="/compras/requisicoes">Voltar</Link>
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}</p>}
      {sp.erro && <p className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>O rascunho foi salvo, mas não foi enviado: {sp.erro}</p>}

      {/* Faixa de papel: o que esta tela pede de quem está olhando. */}
      {decide && <p className="alert alert-info" style={{ marginBottom: 14 }}>Esta requisição está na sua alçada e aguarda a sua decisão.</p>}
      {motivoSemAlcada && <p className="alert alert-info" style={{ marginBottom: 14 }}>Consulta: {motivoSemAlcada}</p>}
      {dono && r.status === "devolvida" && <p className="alert alert-error" style={{ marginBottom: 14 }}>Devolvida para ajustes: veja o motivo no histórico, ajuste e envie de novo.</p>}

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2>{r.area}</h2>
          <span><span className={`badge ${STATUS[r.status].badge}`}>{STATUS[r.status].nome}</span></span>
        </div>
        <p style={{ marginBottom: 14 }}>{r.justificativa}</p><Origem id={r.id}/>
        <dl className="titulo-cab">
          <div><dt>Solicitante</dt><dd>{r.solicitante}{dono ? " (você)" : ""}</dd></div>
          <div><dt>Necessidade</dt><dd>{data(r.data_necessidade)}</dd></div>
          <div><dt>Prioridade</dt><dd>{PRIORIDADES[r.prioridade]}</dd></div>
          <div><dt>A comprar (estimado)</dt><dd>{moeda(r.valor)}</dd></div>
          <div><dt>Próxima ação</dt><dd>{decide ? "Você (aprovar)" : proximaAcao({ status: r.status, compra_pendente: compraPendente, entrega_pendente: entregaPendente })}</dd></div>
          <div><dt>Criada em</dt><dd>{r.criado_em}</dd></div>
          <div><dt>Enviada em</dt><dd>{r.enviada_em ?? "-"}</dd></div>
          <div><dt>Decisão</dt><dd>{r.aprovador ? `${r.aprovador} em ${r.decidida_em}` : "-"}</dd></div>
        </dl>
      </div>

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Itens</h2><span className="card-note">{r.itens.length} item(ns){totalEstoque ? ` · ${totalEstoque} com atendimento pelo almoxarifado` : ""}</span></div>
        <Acervo><table>
          <thead><tr><th>#</th><th>Item</th><th>Centro</th><th className="num">Qtd.</th><th>Almoxarifado</th><th>Compra</th><th className="num">Unit. estim.</th><th className="num">Total a comprar</th></tr></thead>
          <tbody>
            {r.itens.map((i) => (
              <tr key={i.id}>
                <td>{i.ordem}</td>
                <td className="ellipsis">
                  {i.codigo && <span className="small muted">{i.codigo} · </span>}{i.descricao}
                  {(i.justificativa || i.data_necessidade) && <div className="small muted">{[i.justificativa, i.data_necessidade && `até ${data(i.data_necessidade)}`].filter(Boolean).join(" · ")}</div>}
                </td>
                <td className="small">{i.centro}</td>
                <td className="num">{qbr(i.quantidade)} {i.unidade}</td>
                <td className="small">
                  {i.qtd_estoque > 0 ? (
                    <>
                      {qbr(i.qtd_estoque)} {i.unidade} · {i.local}
                      <div>{i.reserva_status === "entregue" ? <span className="badge badge-ok">Entregue a {i.recebido_por} em {i.entregue_em}</span>
                        : i.reserva_status === "ativa" ? <span className="badge badge-info">Reservado, aguardando entrega</span>
                        : <span className="badge badge-muted">Reserva na aprovação</span>}</div>
                    </>
                  ) : "-"}
                </td>
                <td className="small">
                  {i.qtd_compra > 0 ? <>{qbr(i.qtd_compra)} {i.unidade}{i.status_compra && <div><span className={`badge ${i.status_compra === "comprado" ? "badge-ok" : "badge-atencao"}`}>{STATUS_COMPRA[i.status_compra]}</span></div>}</> : "-"}
                  {pedidos.filter((x) => x.requisicao_item_id === i.id).map((x) => (
                    <div key={x.pedido_id} className="small">
                      {vePedidos ? <Link href={`/compras/pedidos/${x.pedido_id}`}>{x.numero}</Link> : x.numero}: {qbr(x.quantidade)} · {STATUS_PEDIDO[x.status].nome.toLowerCase()}
                    </div>
                  ))}
                </td>
                <td className="num">{i.valor_unitario_estimado != null ? moeda(i.valor_unitario_estimado) : "-"}</td>
                <td className="num">{i.qtd_compra > 0 && i.valor_unitario_estimado ? moeda(Math.round(i.qtd_compra * i.valor_unitario_estimado * 100) / 100) : "-"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={7}><strong>Total estimado a comprar</strong></td><td className="num"><strong>{moeda(r.valor)}</strong></td></tr></tfoot>
        </table></Acervo>
      </div>

      {(r.pode.editar || r.pode.enviar || decide || r.pode.cancelar) && (
        <div className="card stack" style={{ marginBottom: 14 }}>
          <h2>{decide ? "Sua decisão" : "Ações"}</h2>
          <div className="grid grid-2">
            {r.pode.editar && <div><Link className="btn btn-ghost" href={`/compras/requisicoes/${r.id}/editar`}>Ajustar itens e dados</Link></div>}
            {r.pode.enviar && <details className="acao"><summary className="btn">Enviar para aprovação</summary><Decisao id={r.id} acao="enviar" /></details>}
            {decide && <details className="acao" open><summary className="btn">Aprovar</summary><Decisao id={r.id} acao="aprovar" /></details>}
            {r.pode.devolver && <details className="acao"><summary className="btn btn-ghost">Devolver para ajustes</summary><Decisao id={r.id} acao="devolver" /></details>}
            {r.pode.recusar && <details className="acao"><summary className="btn btn-danger">Recusar</summary><Decisao id={r.id} acao="recusar" perigo /></details>}
            {r.pode.cancelar && <details className="acao"><summary className="btn btn-danger">Cancelar requisição</summary><Decisao id={r.id} acao="cancelar" perigo /></details>}
          </div>
          {decide && <p className="small muted">Na aprovação, o que vem do almoxarifado é reservado (a baixa só acontece na entrega) e o restante vira necessidade de compra.</p>}
        </div>
      )}

      <div className="grid grid-2">
        <div className="card stack">
          <h2>Anexos</h2>
          {r.anexos.length === 0 ? <p className="small muted">Nenhum anexo.</p> : (
            <ul className="plano-lista">
              {r.anexos.map((a) => (
                <li key={a.id} style={{ justifyContent: "space-between" }}>
                  <a href={`/api/compras/requisicoes/${r.id}/anexos/${a.id}`+assinarRequisicao(a.id,u.id)}>{a.nome}</a>
                  <span className="small muted">{kb(a.tamanho)} · {a.usuario ?? "-"} · {a.quando}</span>
                  {r.pode.editar && (
                    <form action={removerAnexoAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="anexo_id" value={a.id} /><button className="btn btn-ghost btn-sm">Remover</button></form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {r.pode.editar && <Anexar id={r.id} />}
          {r.pode.editar && <p className="small muted">PDF, imagem, Excel ou Word, até 3 MB (orçamento, foto, especificação).</p>}
        </div>
        <div className="card stack">
          <h2>Histórico</h2>
          <ol className="historico">
            {r.historico.map((h, i) => (
              <li key={i}>
                <strong>{ACAO[h.acao] ?? h.acao}</strong> <span className="small muted">por {h.usuario ?? "-"} em {h.quando}</span>
                {h.motivo && <div className="small">Motivo: {h.motivo}</div>}
                {h.acao === "aprovar" && Array.isArray(h.detalhes.ajustes_de_estoque) && h.detalhes.ajustes_de_estoque.length > 0 && (
                  <div className="small neg">O saldo do estoque mudou: parte do que viria do almoxarifado passou para compra.</div>
                )}
                {h.acao === "entrega" && <div className="small">{String(h.detalhes.quantidade)} entregue(s), movimento {String(h.detalhes.movimento)}, recebido por {String(h.detalhes.recebido_por)}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
