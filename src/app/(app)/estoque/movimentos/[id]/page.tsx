import { AtletaLink } from "@/components/atleta-link";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { EstornoMovimento } from "@/components/estoque-movimento-forms";
import { data, moeda } from "@/lib/format";
import { DESTINOS, MOTIVOS_BAIXA, MOTIVOS_EXTRA, ORIGEM_MOV, TIPO_MOV, entra, podeEstornarMovimento, type Destino, type MotivoBaixa } from "@/lib/estoque/regras";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { disponivelItemLocal, obterMovimento } from "@/server/estoque";

export const metadata = { title: "Movimento de estoque" };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const OK: Record<string, string> = { entrada: "Entrada registrada.", baixa: "Baixa registrada.", estorno: "Estorno registrado: este é o movimento oposto." };

export default async function MovimentoPagina({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("estoque");
  const m = await obterMovimento(u, (await params).id);
  if (!m) notFound();
  const sp = await searchParams;
  const saldo = await disponivelItemLocal(m.item_id, m.local_id);
  const bloqueio = podeEstornarMovimento({ origem_tipo: m.origem_tipo, estorno_de: m.estorno_de, estornado: !!m.estornado_por_id });
  const estorna = permite(u.perfil, "est.estoque", "estornar") && !bloqueio;
  return (
    <>
      <PageHead titulo={m.numero} kicker={`${TIPO_MOV[m.tipo]} · ${ORIGEM_MOV[m.origem_tipo]}`}>
        <Link className="btn btn-ghost" href={`/estoque/movimentos?item=${m.item_id}`}>Movimentos do item</Link>
        <Link className="btn btn-ghost" href="/estoque/movimentos">Voltar</Link>
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}</p>}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2>{m.codigo} · {m.item}</h2>
          <span style={{ display: "flex", gap: 6 }}>
            <span className={`badge ${entra(m.tipo) ? "badge-ok" : "badge-alerta"}`}>{entra(m.tipo) ? "+" : "-"}{qbr(m.quantidade)} {m.unidade}</span>
            {m.estornado_por_id && <span className="badge badge-muted">Estornado</span>}
          </span>
        </div>
        <dl className="titulo-cab">
          <div><dt>Local</dt><dd>{m.local}</dd></div>
          <div><dt>Data</dt><dd>{data(m.data_movimento)}</dd></div>
          <div><dt>Registrado</dt><dd>{m.usuario ?? "-"} em {m.criado_em}</dd></div>
          <div><dt>Saldo atual no local</dt><dd>{qbr(saldo.fisico)} físico · {qbr(saldo.disponivel)} disponível</dd></div>
          {m.lote && <div><dt>Lote</dt><dd>{m.lote}</dd></div>}
          {m.validade && <div><dt>Validade</dt><dd>{data(m.validade)}</dd></div>}
          {m.documento_ref && <div><dt>Documento</dt><dd>{m.documento_ref}</dd></div>}
          {m.custo_unitario != null && <div><dt>Custo unitário</dt><dd>{moeda(m.custo_unitario)}</dd></div>}
        </dl>
      </div>
      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card stack">
          <h2>Vínculos</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {m.recebimento && <li>Recebimento <strong>{m.recebimento}</strong> do pedido <Link href={`/compras/pedidos/${m.pedido_id}`}>{m.pedido}</Link>{m.documento_fiscal ? ` · ${m.documento_fiscal}` : ""}</li>}
            {m.requisicao_origem && <li>Entrega da requisição <Link href={`/compras/requisicoes/${m.requisicao_origem_id}`}>{m.requisicao_origem}</Link></li>}
            {m.motivo && <li>Motivo: <strong>{MOTIVOS_BAIXA[m.motivo as MotivoBaixa] ?? MOTIVOS_EXTRA[m.motivo] ?? m.motivo}</strong></li>}
            {m.destino_tipo && (
              <li>Destino: <strong>{DESTINOS[m.destino_tipo as Destino] ?? "Atleta"}</strong>{" · "}
                {m.destino_requisicao ? <Link href={`/compras/requisicoes/${m.destino_requisicao_id}`}>{m.destino_requisicao}</Link> : m.destino_centro ?? ""}
                {m.destino_descricao && <>{(m.destino_centro || m.destino_requisicao) && " · "}<AtletaLink id={m.atleta_id}>{m.destino_descricao}</AtletaLink></>}
              </li>
            )}
            {m.estorno_de && <li>Estorno de <Link href={`/estoque/movimentos/${m.estorno_de}`}>{m.estorno_de_numero}</Link>: {m.motivo_estorno}</li>}
            {m.estornado_por_id && <li>Estornado por <Link href={`/estoque/movimentos/${m.estornado_por_id}`}>{m.estornado_por_numero}</Link></li>}
            {m.observacao && <li>Observação: {m.observacao}</li>}
            {!m.recebimento && !m.requisicao_origem && !m.destino_tipo && !m.estorno_de && !m.estornado_por_id && <li className="muted">{ORIGEM_MOV[m.origem_tipo]}, sem documento ligado.</li>}
          </ul>
        </div>
        <div className="card stack">
          <h2>Estorno</h2>
          {estorna ? <EstornoMovimento id={m.id} chave={randomUUID()} /> : <p className="small muted">{bloqueio ?? "Seu perfil não estorna movimentos."}</p>}
          {m.recebimento && permite(u.perfil, "cmp.pedidos", "estornar") && <Link className="btn btn-ghost btn-sm" href={`/compras/pedidos/${m.pedido_id}`}>Ir ao pedido para estornar o recebimento</Link>}
        </div>
      </div>
    </>
  );
}
