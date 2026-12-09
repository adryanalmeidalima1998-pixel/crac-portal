import Link from "next/link";
import { Kpi, PageHead, uuidOuNull, Vazio } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { baixaAction } from "@/server/actions/lancamentos";
import { centros, vencimentos } from "@/server/finance/painel";

const JANELAS = [
  { id: "todas", nome: "Tudo em aberto", dias: null },
  { id: "atrasadas", nome: "Em atraso", dias: -1 },
  { id: "7", nome: "Próximos 7 dias", dias: 7 },
  { id: "30", nome: "Próximos 30 dias", dias: 30 },
] as const;

export async function Vencimentos({ tipo, sp }: { tipo: "despesa" | "receita"; sp: Record<string, string | undefined> }) {
  const u = await exigirUsuario();
  const h = hojeBR();
  const janela = JANELAS.find((j) => j.id === sp.situacao) ?? JANELAS[0];
  const centro = uuidOuNull(sp.centro);
  const [todos, listaCentros] = await Promise.all([vencimentos(tipo, { centro, limite: 2000 }), centros()]);
  const itens = todos.filter((v) => (janela.dias === null ? true : janela.dias < 0 ? v.dias < 0 : v.dias >= 0 && v.dias <= janela.dias));
  const soma = (f: (d: number) => boolean) => todos.filter((v) => f(v.dias)).reduce((a, v) => a + v.valor, 0);
  const pagar = tipo === "despesa";
  const base = pagar ? "/contas-a-pagar" : "/contas-a-receber";
  const edita = podeEditar(u);
  return (
    <>
      <PageHead titulo={pagar ? "Contas a pagar" : "Contas a receber"} kicker={pagar ? "Despesas em aberto, por vencimento" : "Receitas em aberto, por vencimento"}>
        {edita && <Link className="btn" href={`/lancamentos/novo?tipo=${tipo}&voltar=${base}`}>{pagar ? "Nova conta a pagar" : "Nova conta a receber"}</Link>}
      </PageHead>
      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Em atraso" valor={<span className={soma((d) => d < 0) ? "neg" : undefined}>{moeda(soma((d) => d < 0))}</span>} cor="#b42318" />
        <Kpi label="Vence em 7 dias" valor={moeda(soma((d) => d >= 0 && d <= 7))} cor="#986400" />
        <Kpi label="De 8 a 30 dias" valor={moeda(soma((d) => d > 7 && d <= 30))} />
        <Kpi label="Depois de 30 dias" valor={moeda(soma((d) => d > 30))} cor="#71717a" />
      </div>
      <div className="card toolbar no-print" style={{ marginBottom: 14, padding: 12, justifyContent: "space-between" }}>
        <div className="toolbar">
          {JANELAS.map((j) => (
            <Link key={j.id} className="chip" aria-current={janela.id === j.id ? "true" : undefined} href={`${base}?situacao=${j.id}${centro ? `&centro=${centro}` : ""}`}>{j.nome}</Link>
          ))}
        </div>
        <form className="toolbar">
          <input type="hidden" name="situacao" value={janela.id} />
          <select name="centro" defaultValue={centro ?? ""} aria-label="Centro de custo">
            <option value="">Todos os centros de custo</option>
            {listaCentros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <button className="btn btn-dark btn-sm">Filtrar</button>
        </form>
      </div>
      {itens.length === 0 ? <Vazio titulo="Nada aqui">{janela.id === "atrasadas" ? "Nenhuma conta em atraso." : "Sem contas em aberto nessa janela."}</Vazio> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Vencimento</th><th>Descrição</th><th>{pagar ? "Fornecedor" : "Pagador"}</th><th>Categoria</th><th>Centro</th><th className="num">Valor</th>{edita && <th className="no-print">{pagar ? "Pagar" : "Receber"}</th>}</tr></thead>
            <tbody>
              {itens.map((v) => (
                <tr key={v.id}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {data(v.vencimento)}<br />
                    {v.dias < 0 ? <span className="badge badge-alerta">{-v.dias} dia(s) de atraso</span> : v.dias === 0 ? <span className="badge badge-atencao">Vence hoje</span> : v.dias <= 7 ? <span className="badge badge-atencao">em {v.dias} dia(s)</span> : null}
                  </td>
                  <td className="ellipsis">{edita ? <Link href={`/lancamentos/${v.id}`}>{v.descricao}</Link> : v.descricao}{v.documento && <div className="small muted">Doc. {v.documento}</div>}</td>
                  <td className="small">{v.contraparte ?? "-"}</td>
                  <td className="small">{v.categoria ?? "-"}</td>
                  <td className="small">{v.centro ?? "-"}</td>
                  <td className="num">{moeda(v.valor)}</td>
                  {edita && (
                    <td className="no-print">
                      <form action={baixaAction} className="toolbar" style={{ flexWrap: "nowrap" }}>
                        <input type="hidden" name="id" value={v.id} />
                        <input type="date" name="pagamento" defaultValue={h.iso} aria-label="Data" style={{ width: 140 }} required />
                        <button className="btn btn-sm">{pagar ? "Pago" : "Recebido"}</button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={5}>Total ({itens.length})</td><td className="num">{moeda(itens.reduce((a, v) => a + v.valor, 0))}</td>{edita && <td />}</tr></tfoot>
          </table>
        </div>
      )}
    </>
  );
}
