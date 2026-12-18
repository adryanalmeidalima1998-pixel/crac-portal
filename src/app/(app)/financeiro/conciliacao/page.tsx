import { Acervo } from "@/components/acervo";
import {Previa} from "@/components/tesouraria"
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormGer } from "@/components/gerencial-forms";
import { Kpi, PageHead, uuidOuNull, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { exigirUsuario } from "@/server/auth";
import { podeGerencial } from "@/server/finance/gerencial";
import { painelConciliacao } from "@/server/finance/orcamento";

export const metadata = { title: "Conciliação bancária" };

export default async function Conciliacao({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const u = await exigirUsuario();
  if (!podeGerencial(u, "ver")) notFound();
  const sp = await searchParams;
  const p = await painelConciliacao(u, uuidOuNull(sp.conta));
  const pode = podeGerencial(u, "conciliar");
  if (!p.conta)
    return (<><PageHead titulo="Conciliação bancária" kicker="Extrato do banco x lançamentos do portal" /><Vazio titulo="Nenhuma conta bancária ativa">Cadastre a conta do clube para importar o extrato.</Vazio></>);
  const pend = p.linhas.filter((l) => l.situacao === "pendente");
  return (
    <>
      <PageHead titulo="Conciliação bancária" kicker="Extrato do banco (OFX ou CSV) x lançamentos realizados do portal" />
      <div className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        {p.contas.map((c) => (
          <Link key={c.id} className="chip" aria-current={c.id === p.conta!.id ? "true" : undefined} href={`/financeiro/conciliacao?conta=${c.id}`}>
            {c.nome}{c.pendentes ? ` · ${c.pendentes} pendente(s)` : ""}
          </Link>
        ))}
      </div>
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Pendentes" valor={p.conta.pendentes} cor="#986400" />
        <Kpi label="Conciliadas" valor={p.conta.conciliadas} cor="#147d53" />
        <Kpi label="Fora da conciliação" valor={p.conta.ignoradas} foot="Com motivo registrado" cor="#063b5c" />
        <Kpi label="Extrato até" valor={p.conta.ultimo ? data(p.conta.ultimo) : "-"} cor="#18181b" />
      </div>
      {pode && (
        <div className="grid grid-2" style={{ marginBottom: 14 }}>
          <div className="card">
            <div className="card-head"><h2>Importar extrato</h2><span className="card-note">{p.conta.nome}</span></div>
            <FormGer campos={{ acao: "importar_extrato", conta_id: p.conta.id }} rotulo="Gerar prévia" arquivo>
              <label>Arquivo do banco (OFX ou CSV)<input type="file" name="arquivo" accept=".ofx,.csv,text/csv,application/x-ofx" required /></label>
              <p className="small muted">OFX é a exportação padrão do internet banking. No CSV, use as colunas Data, Descrição (ou Histórico) e Valor, com débitos negativos. O mesmo arquivo não entra duas vezes, e linhas repetidas em extratos sobrepostos são ignoradas.</p>
            </FormGer><Previa u={u} conta={p.conta.id}/>
          </div>
          <div className="card">
            <div className="card-head"><h2>Como a conciliação funciona</h2></div>
            <p className="small">Cada linha do extrato procura um lançamento realizado da mesma conta com o mesmo valor (crédito com receita, débito com despesa) e data até 3 dias de distância. Só concilia sozinha quando há um único candidato; o resto fica para você escolher.</p>
            <p className="small muted">Baixas de títulos geram lançamentos realizados, então entram aqui também. A fonte bancária definitiva (API do banco ou envio do contador) está registrada como decisão pendente.</p>
            <FormGer campos={{ acao: "auto", conta_id: p.conta.id }} rotulo="Tentar conciliar de novo" inline />
          </div>
        </div>
      )}
      <div className="card table-wrap">
        <div className="card-head"><h2>Linhas do extrato</h2><span className="card-note">{pend.length} pendente(s) primeiro</span></div>
        {p.linhas.length ? (
          <Acervo><table>
            <thead><tr><th>Data</th><th>Descrição no banco</th><th className="num">Valor</th><th>Situação</th>{pode && <th>Ação</th>}</tr></thead>
            <tbody>
              {p.linhas.map((l) => {
                const cand = p.livres.filter((c) => Math.round((c.tipo === "receita" ? c.valor : -c.valor) * 100) === Math.round(l.valor * 100));
                return (
                  <tr key={l.id}>
                    <td>{data(l.data)}</td><td className="ellipsis">{l.descricao}</td>
                    <td className={`num ${l.valor < 0 ? "neg" : "pos"}`}>{moeda(l.valor)}</td>
                    <td className="small">
                      {l.situacao === "conciliado" && <><span className="badge badge-ok">Conciliada{l.regra === "automatica" ? " (auto)" : ""}</span><div className="muted">{l.lanc_desc}{l.lanc_doc ? ` · ${l.lanc_doc}` : ""}</div></>}
                      {l.situacao === "ignorado" && <><span className="badge badge-muted">Fora</span><div className="muted">{l.motivo}</div></>}
                      {l.situacao === "pendente" && <span className="badge badge-atencao">Pendente</span>}
                    </td>
                    {pode && (
                      <td>
                        {l.situacao === "pendente" ? (
                          <div className="stack" style={{ gap: 6 }}>
                            {cand.length > 0 && (
                              <FormGer campos={{ acao: "conciliar", linha_id: l.id }} rotulo="Conciliar" inline>
                                <select name="lancamento_id" required aria-label="Lançamento">{cand.map((c) => <option key={c.id} value={c.id}>{data(c.data)} · {c.descricao.slice(0, 40)}</option>)}</select>
                              </FormGer>
                            )}
                            <FormGer campos={{ acao: "ignorar", linha_id: l.id }} rotulo="Deixar fora" inline>
                              <input name="motivo" required minLength={3} maxLength={300} placeholder="Motivo" aria-label="Motivo" />
                            </FormGer>
                          </div>
                        ) : <FormGer campos={{ acao: "desfazer", linha_id: l.id }} rotulo="Desfazer" inline />}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table></Acervo>
        ) : <p className="muted small">Nenhum extrato importado nesta conta.</p>}
      </div>
    </>
  );
}
