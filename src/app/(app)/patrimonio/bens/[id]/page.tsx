import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao } from "@/components/patrimonio-forms";
import { data, moeda } from "@/lib/format";
import { CATEGORIAS_BEM, SITUACOES_BEM, SITUACOES_MANUTENCAO } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { obterBem } from "@/server/patrimonio/bens";
import { locaisPatrimonio } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Bem" };
const OK: Record<string, string> = { salvo: "Bem salvo.", transferir: "Bem transferido.", baixar: "Bem baixado do patrimônio." };
const ACAO: Record<string, string> = { criar: "Cadastrou", editar: "Alterou dados", transferir: "Transferiu", baixar: "Baixou", em_manutencao: "Entrou em manutenção", em_uso: "Voltou ao uso" };

export default async function Bem({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("patrimonio");
  const b = await obterBem(u, (await params).id);
  if (!b) notFound();
  const sp = await searchParams;
  const ativo = b.situacao !== "baixado";
  const locais = b.pode_cadastrar && ativo ? (await locaisPatrimonio(u)).filter((l) => l.entidade_id === b.entidade_id && l.id !== b.imovel_id) : [];
  return (
    <>
      <PageHead titulo={b.descricao} kicker={`${b.codigo}${b.plaqueta ? ` · plaqueta ${b.plaqueta}` : ""} · ${CATEGORIAS_BEM[b.categoria]}`}>
        <Link className="btn btn-ghost" href="/patrimonio/bens">Voltar</Link>
        {b.pode_cadastrar && ativo && <Link className="btn btn-ghost" href={`/patrimonio/bens/${b.id}/editar`}>Editar</Link>}
        {b.pode_manutencao && ativo && <Link className="btn btn-ghost" href={`/patrimonio/manutencoes/nova?bem=${b.id}${b.imovel_id ? `&imovel=${b.imovel_id}` : ""}`}>Abrir manutenção</Link>}
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}</p>}
      <div className="card stack" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Cadastro</h2><span className={`badge ${SITUACOES_BEM[b.situacao].badge}`}>{SITUACOES_BEM[b.situacao].nome}</span></div>
        <dl className="titulo-cab">
          <div><dt>Local</dt><dd>{b.imovel_id ? <Link href={`/patrimonio/imoveis/${b.imovel_id}`}>{b.local}</Link> : "Sem local"}</dd></div>
          <div><dt>Responsável</dt><dd>{b.responsavel ?? "-"}</dd></div>
          <div><dt>Marca / modelo</dt><dd>{[b.marca, b.modelo].filter(Boolean).join(" · ") || "-"}</dd></div>
          <div><dt>Nº de série</dt><dd>{b.numero_serie ?? "-"}</dd></div>
          <div><dt>Aquisição</dt><dd>{b.data_aquisicao ? data(b.data_aquisicao) : "-"}{b.valor_aquisicao != null ? ` · ${moeda(b.valor_aquisicao)}` : ""}</dd></div>
          <div><dt>Entidade</dt><dd>{b.entidade}</dd></div>
        </dl>
        {b.motivo_baixa && <p className="small neg">Baixado: {b.motivo_baixa}</p>}
        {b.observacoes && <p className="small">{b.observacoes}</p>}
        {b.pode_cadastrar && ativo && (
          <div className="toolbar">
            <FormAcao alvo="bem" id={b.id} acao="transferir" rotulo="Transferir" inline chave>
              <select name="para_imovel_id" aria-label="Novo local" defaultValue={locais[0]?.id ?? ""}><option value="">Sem local</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
              <input name="motivo" maxLength={500} placeholder="Motivo (opcional)" aria-label="Motivo" />
            </FormAcao>
            <details><summary className="btn btn-sm btn-ghost">Baixar do patrimônio</summary>
              <div style={{ marginTop: 8 }}><FormAcao alvo="bem" id={b.id} acao="baixar" rotulo="Confirmar baixa" perigo>
                <input name="motivo" required minLength={5} maxLength={500} placeholder="Venda, descarte, doação, perda..." aria-label="Motivo da baixa" />
              </FormAcao></div></details>
          </div>
        )}
      </div>
      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card table-wrap">
          <div className="card-head"><h2>Movimentações de local</h2></div>
          {b.movimentos.length ? <table><tbody>{b.movimentos.map((m, n) => (
            <tr key={n}><td className="small">{m.quando}</td><td>{m.de ?? "sem local"} → {m.para ?? "sem local"}<div className="small muted">{m.usuario}{m.motivo ? ` · ${m.motivo}` : ""}</div></td></tr>
          ))}</tbody></table> : <p className="small muted">Sem movimentações.</p>}
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Manutenções</h2></div>
          {b.manutencoes.length ? <table><tbody>{b.manutencoes.map((m) => (
            <tr key={m.id}><td><Link href={`/patrimonio/manutencoes/${m.id}`}>{m.numero}</Link></td><td>{m.titulo}</td><td className={m.atrasada ? "neg" : undefined}>{data(m.prazo)}</td>
              <td><span className={`badge ${SITUACOES_MANUTENCAO[m.situacao].badge}`}>{SITUACOES_MANUTENCAO[m.situacao].nome}</span></td></tr>
          ))}</tbody></table> : <p className="small muted">Nenhuma manutenção.</p>}
        </div>
      </div>
      <div className="card">
        <div className="card-head"><h2>Histórico</h2></div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          {b.historico.map((h, n) => <li key={n}>{h.quando} · {h.usuario ?? "sistema"} · {ACAO[h.acao] ?? h.acao}{h.detalhes.ordem ? ` (${String(h.detalhes.ordem)})` : ""}{h.detalhes.motivo ? `: ${String(h.detalhes.motivo)}` : ""}{h.detalhes.alteracoes ? ` (${Object.keys(h.detalhes.alteracoes as object).join(", ")})` : ""}</li>)}
        </ul>
      </div>
    </>
  );
}
