import { Acervo } from "@/components/acervo";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { SituacaoTitulo } from "@/components/situacao-titulo";
import { AvisoGravacao } from "@/components/aviso-gravacao";
import { AlterarForm, BaixaForm, CancelarForm, EstornoForm } from "@/components/titulo-acoes";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { query } from "@/server/db";
import { gravacaoLiberada, obterTitulo } from "@/server/finance/titulos";
import { listarCentros, listarNaturezas } from "@/server/cadastros";

export const metadata = { title: "Título financeiro" };
const pagar0 = (tipo: string) => tipo === "pagar";

const ORIGEM: Record<string, string> = {
  manual: "Lançamento manual", folha: "Folha de pagamento", contrato: "Contrato", pedido_compra: "Pedido de compra", patrocinio: "Patrocínio", importacao: "Importação",
};
const FORMA: Record<string, string> = { pix: "PIX", transferencia: "Transferência", boleto: "Boleto", dinheiro: "Dinheiro", cartao: "Cartão", cheque: "Cheque", outra: "Outra" };

export default async function Titulo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ criado?: string; ok?: string }> }) {
  const u = await exigirArea("financeiro");
  const { id } = await params;
  // Fora das entidades do usuário (ou sem permissão), o título "não existe".
  const t = await obterTitulo(u, id);
  if (!t) notFound();
  const sp = await searchParams;
  const criado = sp.criado === "1";
  const OK: Record<string, string> = {
    baixa: pagar0(t.tipo) ? "Pagamento registrado." : "Recebimento registrado.", "baixa-repetida": "Essa baixa já tinha sido registrada (envio repetido).",
    estorno: "Baixa estornada. O lançamento de caixa foi cancelado.", cancelado: "Título cancelado.",
  };
  const ok = sp.ok ? OK[sp.ok] : null;
  const pagar = t.tipo === "pagar";
  const grava = gravacaoLiberada();
  const pode = (a: "baixar" | "estornar" | "cancelar" | "alterar") => grava && permite(u.perfil, "fin.titulos", a);
  const ativo = !t.cancelado;
  const temBaixaAtiva = t.baixas.some((b) => !b.estornada_em);
  const [contas, naturezas, centros] = await Promise.all([
    pode("baixar") ? query<{ id: string; nome: string }>("SELECT id, nome FROM contas WHERE ativo AND verificada_em IS NOT NULL AND entidade_id = $1 ORDER BY nome", [t.entidade_id]) : [],
    pode("alterar") ? listarNaturezas(u) : [],
    pode("alterar") ? listarCentros(u) : [],
  ]);
  const hoje = hojeBR().iso;
  const lista = pagar ? "/financeiro/contas-a-pagar" : "/financeiro/contas-a-receber";

  return (
    <>
      <PageHead titulo={t.numero} kicker={`${pagar ? "Conta a pagar" : "Conta a receber"} · ${t.entidade}`}>
        <Link className="btn btn-ghost" href={lista}>Voltar à lista</Link>
      </PageHead>
      <AvisoGravacao />
      {criado && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Título {t.numero} lançado.</p>}
      {ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{ok}</p>}
      {t.cancelado && (
        <p className="alert alert-error" style={{ marginBottom: 14 }}>
          Cancelado em {t.cancelado_em} por {t.cancelado_por ?? "usuário removido"}. Motivo: {t.motivo_cancelamento}
        </p>
      )}

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2>{t.parceiro}</h2>
          <span><SituacaoTitulo situacao={t.situacao} vencida={t.vencida} tipo={t.tipo} /></span>
        </div>
        <p style={{ marginBottom: 14 }}>{t.descricao}</p>
        <dl className="titulo-cab">
          <div><dt>Entidade</dt><dd>{t.entidade}</dd></div>
          <div><dt>Natureza financeira</dt><dd>{t.natureza}</dd></div>
          <div><dt>Centro de custo</dt><dd>{t.centro}</dd></div>
          <div><dt>Competência</dt><dd>{t.competencia.slice(5, 7)}/{t.competencia.slice(0, 4)}</dd></div>
          <div><dt>Temporada</dt><dd>{t.temporada ?? "-"}</dd></div>
          <div><dt>Documento</dt><dd>{t.documento ?? "-"}</dd></div>
          <div><dt>Valor total</dt><dd>{moeda(t.valor_total)}</dd></div>
          <div><dt>{pagar ? "Pago" : "Recebido"}</dt><dd className="pos">{moeda(t.baixado)}</dd></div>
          <div><dt>Saldo</dt><dd>{moeda(t.saldo)}</dd></div>
          <div><dt>Origem</dt><dd>{ORIGEM[t.origem_tipo] ?? t.origem_tipo}{t.origem_descricao ? ` · ${t.origem_descricao}` : ""}{t.origem_id ? ` (${t.origem_id})` : ""}</dd></div>
          <div><dt>Lançado por</dt><dd>{t.criado_por ?? "-"} em {t.criado_em}</dd></div>
        </dl>
        {t.observacoes && <p className="small muted" style={{ marginTop: 12 }}>{t.observacoes}</p>}
      </div>

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Parcelas</h2><span className="card-note">{t.lista_parcelas.length} parcela(s)</span></div>
        <Acervo><table>
          <thead><tr><th>Parcela</th><th>Vencimento</th><th>Situação</th><th className="num">Valor</th><th className="num">{pagar ? "Pago" : "Recebido"}</th><th className="num">Saldo</th><th /></tr></thead>
          <tbody>
            {t.lista_parcelas.map((p) => (
              <tr key={p.id}>
                <td>{p.numero}/{t.lista_parcelas.length}</td>
                <td>{data(p.vencimento)}</td>
                <td><SituacaoTitulo situacao={p.situacao} vencida={p.vencida} tipo={t.tipo} /></td>
                <td className="num">{moeda(p.valor)}</td>
                <td className="num">{moeda(p.baixado)}</td>
                <td className="num"><strong>{moeda(p.saldo)}</strong></td>
                <td style={{ minWidth: 180 }}>
                  {ativo && p.saldo > 0 && pode("baixar") && (
                    <details className="acao">
                      <summary className="btn btn-sm">{pagar ? "Pagar" : "Receber"}</summary>
                      {pagar ? <Link href={"/financeiro/tesouraria?titulo="+t.id}>Abrir autorização e baixa</Link> : <BaixaForm parcelaId={p.id} saldo={p.saldo} chave={randomUUID()} hoje={hoje} contas={contas} pagar={pagar} />}
                    </details>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table></Acervo>
      </div>

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Baixas</h2><span className="card-note">Pagamentos e recebimentos, inclusive os estornados</span></div>
        {t.baixas.length === 0 ? <p className="muted small">Nenhuma baixa registrada.</p> : (
          <Acervo><table>
            <thead><tr><th>Data</th><th>Parcela</th><th>Forma · conta</th><th className="num">Principal</th><th className="num">Juros/multa</th><th className="num">Desconto</th><th>Registro</th><th /></tr></thead>
            <tbody>
              {t.baixas.map((b) => (
                <tr key={b.id} className={b.estornada_em ? "linha-estornada" : undefined}>
                  <td>{data(b.data_baixa)} {t.origem_tipo==="folha"&&!b.estornada_em&&<a href={"/api/recibo?baixa="+b.id}>Recibo da baixa</a>}</td>
                  <td>{b.parcela}</td>
                  <td className="small">{b.forma ? FORMA[b.forma] : "-"}{b.conta ? ` · ${b.conta}` : ""}{b.observacao && <div className="muted">{b.observacao}</div>}</td>
                  <td className="num">{moeda(b.valor)}</td>
                  <td className="num">{moeda(b.juros + b.multa)}</td>
                  <td className="num">{moeda(b.desconto)}</td>
                  <td className="small sem-risco">
                    {b.criado_por ?? "-"} em {b.criado_em}
                    {b.estornada_em && <div className="neg">Estornada em {b.estornada_em} por {b.estornada_por ?? "-"}: {b.motivo_estorno}</div>}
                  </td>
                  <td className="sem-risco" style={{ minWidth: 160 }}>
                    {!b.estornada_em && pode("estornar") && (
                      <details className="acao"><summary className="btn btn-danger btn-sm">Estornar</summary><EstornoForm baixaId={b.id} /></details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        )}
      </div>

      {ativo && (pode("alterar") || pode("cancelar")) && (
        <div className="grid grid-2">
          {pode("alterar") && (
            <details className="card acao">
              <summary className="btn btn-ghost btn-sm">Alterar dados do título</summary>
              <AlterarForm
                t={t}
                naturezas={naturezas.filter((n) => n.tipo === (pagar ? "despesa" : "receita")).map((n) => ({ id: n.id, nome: n.nome }))}
                centros={centros.map((c) => ({ id: c.id, nome: c.nome }))}
              />
            </details>
          )}
          {pode("cancelar") && (
            <details className="card acao">
              <summary className="btn btn-danger btn-sm">Cancelar título</summary>
              {temBaixaAtiva ? <p className="small muted">Há baixas ativas: estorne-as antes de cancelar.</p> : <CancelarForm tituloId={t.id} />}
            </details>
          )}
        </div>
      )}
    </>
  );
}
