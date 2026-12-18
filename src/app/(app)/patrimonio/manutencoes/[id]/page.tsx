import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao } from "@/components/patrimonio-forms";
import { data, moeda } from "@/lib/format";
import { podeArea } from "@/lib/permissoes";
import { STATUS as STATUS_REQ } from "@/lib/compras/requisicoes";
import { SITUACOES_MANUTENCAO, TIPOS_MANUTENCAO, type SituacaoManutencao } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { obterManutencao } from "@/server/patrimonio/manutencoes";

export const metadata = { title: "Ordem de manutenção" };
const ACAO: Record<string, string> = {
  criar: "Abriu a ordem", editar: "Alterou dados", situacao: "Mudou a situação", requisicao_vinculada: "Vinculou requisição", requisicao_desvinculada: "Desvinculou requisição",
};
const OK: Record<string, string> = {
  salva: "Ordem salva.", situacao: "Situação atualizada.", vincular_requisicao: "Requisição vinculada.", desvincular_requisicao: "Requisição desvinculada.",
};
const PROXIMAS: Record<SituacaoManutencao, { para: SituacaoManutencao; rotulo: string }[]> = {
  aberta: [{ para: "em_andamento", rotulo: "Iniciar" }, { para: "aguardando_compra", rotulo: "Aguardando compra" }],
  em_andamento: [{ para: "aguardando_compra", rotulo: "Aguardando compra" }],
  aguardando_compra: [{ para: "em_andamento", rotulo: "Retomar execução" }],
  concluida: [], cancelada: [],
};
const TITULO: Record<string, string> = { gerado: "título gerado", pendente: "título pendente (integração)", dispensado: "sem título" };

export default async function Manutencao({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("patrimonio");
  const m = await obterManutencao(u, (await params).id);
  if (!m) notFound();
  const sp = await searchParams;
  const s = SITUACOES_MANUTENCAO[m.situacao];
  const ed = m.pode_conduzir;
  const veCompras = podeArea(u.perfil, "compras");
  const veFin = podeArea(u.perfil, "financeiro");
  const c = m.custo;
  return (
    <>
      <PageHead titulo={m.titulo} kicker={`${m.numero} · ${TIPOS_MANUTENCAO[m.tipo]} · prioridade ${m.prioridade}`}>
        <Link className="btn btn-ghost" href="/patrimonio/manutencoes">Voltar</Link>
        {ed && s.aberta && <Link className="btn btn-ghost" href={`/patrimonio/manutencoes/${m.id}/editar`}>Editar</Link>}
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}</p>}

      <div className="card stack" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Situação</h2><span className={`badge ${s.badge}`}>{s.nome}</span></div>
        <dl className="titulo-cab">
          <div><dt>Local</dt><dd>{m.imovel ? <Link href={`/patrimonio/imoveis/${m.imovel_id}`}>{m.imovel}</Link> : "-"}</dd></div>
          {m.bem && <div><dt>Bem</dt><dd><Link href={`/patrimonio/bens/${m.bem_id}`}>{m.bem}</Link></dd></div>}
          <div><dt>Responsável</dt><dd>{m.responsavel}</dd></div>
          <div><dt>Prazo</dt><dd className={m.atrasada ? "neg" : undefined}>{data(m.prazo)}{m.atrasada ? " · atrasada" : ""}</dd></div>
          <div><dt>Aberta por</dt><dd>{m.criado_por ?? "-"} · {m.criado_em}</dd></div>
          {m.concluida_em && <div><dt>Concluída em</dt><dd>{data(m.concluida_em)}</dd></div>}
        </dl>
        {m.descricao && <p className="small">{m.descricao}</p>}
        {m.solucao && <p className="small"><strong>O que foi feito:</strong> {m.solucao}</p>}
        {m.motivo_cancelamento && <p className="small neg">Cancelada: {m.motivo_cancelamento}</p>}
        {ed && (
          <div className="toolbar">
            {PROXIMAS[m.situacao].map((p) => <FormAcao key={p.para} alvo="manutencao" id={m.id} acao="situacao" rotulo={p.rotulo} inline chave extra={{ para: p.para }} />)}
            {s.aberta && <details><summary className="btn btn-sm">Concluir</summary>
              <div style={{ marginTop: 8 }}><FormAcao alvo="manutencao" id={m.id} acao="situacao" rotulo="Concluir ordem" chave extra={{ para: "concluida" }}>
                <textarea name="solucao" rows={2} required minLength={5} maxLength={4000} placeholder="O que foi feito" aria-label="O que foi feito" />
              </FormAcao></div></details>}
            {s.aberta && <details><summary className="btn btn-sm btn-ghost">Cancelar</summary>
              <div style={{ marginTop: 8 }}><FormAcao alvo="manutencao" id={m.id} acao="situacao" rotulo="Cancelar ordem" perigo chave extra={{ para: "cancelada" }}>
                <input name="motivo" required minLength={5} maxLength={500} placeholder="Motivo" aria-label="Motivo do cancelamento" />
              </FormAcao></div></details>}
            {m.situacao === "concluida" && <details><summary className="btn btn-sm btn-ghost">Reabrir</summary>
              <div style={{ marginTop: 8 }}><FormAcao alvo="manutencao" id={m.id} acao="situacao" rotulo="Reabrir" chave extra={{ para: "em_andamento" }}>
                <input name="motivo" required minLength={5} maxLength={500} placeholder="Por que reabrir" aria-label="Motivo" />
              </FormAcao></div></details>}
          </div>
        )}
      </div>

      <div className="painel-kpis" style={{ marginBottom: 14 }}>
        {[
          ["Custo previsto", c.previsto, "informado na ordem"],
          ["Comprometido", c.comprometido, "pedidos de compra aprovados ou enviados"],
          ["Custo efetivo", c.efetivo, "recebido com documento fiscal (origem financeira)"],
          ["Pago", c.pago, "parte baixada dos títulos a pagar"],
        ].map(([t, v, n]) => (
          <div key={t as string} className="card stack" style={{ gap: 4 }}>
            <span className="small muted" style={{ textTransform: "uppercase", letterSpacing: 0.6, fontWeight: 700 }}>{t}</span>
            <strong style={{ fontSize: "1.35rem" }}>{moeda(v as number)}</strong>
            <span className="small muted">{n}</span>
          </div>
        ))}
      </div>
      {c.efetivo > 0 && <p className="small" style={{ marginTop: -6, marginBottom: 14 }}>
        Efetivo {c.desvio >= 0 ? "acima" : "abaixo"} do previsto em {moeda(Math.abs(c.desvio))}{c.desvio_pct != null ? ` (${c.desvio_pct.toLocaleString("pt-BR")}%)` : ""}.
        {c.sem_titulo > 0 && <span className="muted"> {moeda(c.sem_titulo)} recebido(s) ainda sem título gerado no financeiro.</span>}
      </p>}

      <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Requisições de compra</h2></div>
        {m.requisicoes.length ? (
          <table><tbody>{m.requisicoes.map((r) => (
            <tr key={r.id}>
              <td>{veCompras ? <Link href={`/compras/requisicoes/${r.id}`}>{r.numero}</Link> : r.numero}</td>
              <td><span className={`badge ${STATUS_REQ[r.status].badge}`}>{STATUS_REQ[r.status].nome}</span></td>
              <td className="small">{r.solicitante}</td><td className="num">{moeda(r.valor)} <span className="small muted">estimado</span></td>
              <td>{ed && !r.com_pedido && <FormAcao alvo="manutencao" id={m.id} acao="desvincular_requisicao" rotulo="Desvincular" inline extra={{ requisicao_id: r.id }} />}</td>
            </tr>
          ))}</tbody></table>
        ) : <p className="small muted">Nenhuma requisição vinculada.</p>}
        {ed && s.aberta && (
          <div className="toolbar">
            {m.pode_requisitar && <Link className="btn btn-sm" href={`/compras/requisicoes/nova?manutencao=${m.id}`}>Nova requisição para esta ordem</Link>}
            {m.vinculaveis.length > 0 && (
              <FormAcao alvo="manutencao" id={m.id} acao="vincular_requisicao" rotulo="Vincular requisição existente" inline>
                <select name="requisicao_id" required aria-label="Requisição">{m.vinculaveis.map((r) => <option key={r.id} value={r.id}>{r.numero} · {STATUS_REQ[r.status as keyof typeof STATUS_REQ]?.nome} · {r.justificativa}</option>)}</select>
              </FormAcao>
            )}
          </div>
        )}
      </div>

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Origem do custo</h2><span className="card-note">requisição → pedido → recebimento → documento fiscal → título</span></div>
        {m.origem.length ? (
          <Acervo><table>
            <thead><tr><th>Requisição</th><th>Pedido</th><th>Item</th><th className="num">Valor no pedido</th><th>Recebimento</th><th>Documento</th><th>Título</th></tr></thead>
            <tbody>{m.origem.map((o, n) => (
              <tr key={n}>
                <td>{o.requisicao}</td>
                <td>{veCompras ? <Link href={`/compras/pedidos/${o.pedido_id}`}>{o.pedido}</Link> : o.pedido}<div className="small muted">{o.pedido_status}</div></td>
                <td>{o.item}<div className="small muted">{o.qtd_pedido.toLocaleString("pt-BR")} pedida(s)</div></td>
                <td className="num">{moeda(o.valor_item_pedido)}</td>
                <td>{o.recebimento ? <>{o.recebimento}<div className="small muted">{o.qtd_recebida?.toLocaleString("pt-BR")} em {data(o.recebimento_data)}</div></> : <span className="small muted">a receber</span>}</td>
                <td>{o.documento ?? "-"}{o.titulo_situacao && !o.titulo && <div className="small muted">{TITULO[o.titulo_situacao]}</div>}</td>
                <td>{o.titulo ? (veFin && o.titulo_id ? <Link href={`/financeiro/titulos/${o.titulo_id}`}>{o.titulo}</Link> : o.titulo) : "-"}
                  {o.titulo && o.titulo_valor ? <div className="small muted">{moeda(o.titulo_baixado ?? 0)} de {moeda(o.titulo_valor)} pago</div> : null}</td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        ) : <p className="small muted">Ainda não há pedido de compra para as requisições desta ordem.</p>}
      </div>

      <div className="card">
        <div className="card-head"><h2>Histórico</h2></div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          {m.historico.map((h, n) => (
            <li key={n}>{h.quando} · {h.usuario ?? "sistema"} · {ACAO[h.acao] ?? h.acao}
              {h.acao === "situacao" ? `: ${SITUACOES_MANUTENCAO[h.detalhes.de as SituacaoManutencao]?.nome} → ${SITUACOES_MANUTENCAO[h.detalhes.para as SituacaoManutencao]?.nome}` : ""}
              {h.detalhes.requisicao ? ` ${String(h.detalhes.requisicao)}` : ""}{h.detalhes.motivo ? ` (${String(h.detalhes.motivo)})` : ""}
              {h.detalhes.alteracoes ? ` (${Object.keys(h.detalhes.alteracoes as object).join(", ")})` : ""}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
