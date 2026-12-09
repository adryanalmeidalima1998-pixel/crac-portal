import Link from "next/link";
import { Barras } from "@/components/graficos";
import { COR_GRUPO } from "@/lib/cores";
import { Kpi, PageHead, Vazio } from "@/components/ui";
import { GRUPOS, COMPONENTES } from "@/lib/folha/planilha";
import { temErroTotal } from "@/lib/folha/planilha";
import { mesCurto, mesLongo, moeda } from "@/lib/format";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { detalheMes, resumoMeses, type ItemFolha } from "@/server/folha/consultas";

export const metadata = { title: "Folha e custos" };

export default async function Folha({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const u = await exigirUsuario();
  const meses = await resumoMeses();
  if (!meses.length)
    return (
      <>
        <PageHead titulo="Folha e custos" kicker="Custo mensal de pessoal e despesas fixas" />
        <Vazio titulo="Nenhuma folha importada">{podeEditar(u) && <Link className="btn" href="/importar">Importar a planilha do clube</Link>}</Vazio>
      </>
    );
  const sp = await searchParams;
  const atual = meses.find((m) => m.competencia === sp.mes) ?? meses[meses.length - 1];
  const d = (await detalheMes(atual.competencia))!;
  const liquido = atual.bruto - atual.descontos;
  const saldo = atual.entradas - liquido;
  const obs = d.itens.filter((i) => i.observacao);
  const maiores = [...d.itens].filter((i) => i.remuneracao).sort((a, b) => (b.remuneracao ?? 0) - (a.remuneracao ?? 0)).slice(0, 10);

  return (
    <>
      <PageHead titulo="Folha e custos" kicker={`${mesLongo(atual.competencia)} · aba ${atual.aba}`}>
        <Link className="btn btn-ghost" href={`/indicadores?mes=${atual.competencia}`}>Indicadores do mês</Link>
        <a className="btn" href={`/api/pdf/mes?mes=${atual.competencia}`} target="_blank" rel="noopener">PDF do mês</a>
      </PageHead>
      <div className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        {meses.map((m) => (
          <Link key={m.competencia} className="chip" aria-current={m.competencia === atual.competencia ? "true" : undefined} href={`/folha?mes=${m.competencia}`}>
            {mesCurto(m.competencia)}{temErroTotal(m.avisos) ? " ⚠" : ""}
          </Link>
        ))}
      </div>

      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Custo do mês" valor={moeda(atual.bruto)} foot={atual.descontos ? `${moeda(liquido)} já tirando ${moeda(atual.descontos)} de descontos` : `${atual.pessoas} pessoas na folha`} cor="#0a7bb8" />
        <Kpi label="Entradas previstas" valor={moeda(atual.entradas)} foot={d.entradas.length ? `${d.entradas.length} fonte(s)` : "A aba não traz entradas"} cor="#147d53" />
        {atual.entradas ? (
          <Kpi label="Saldo do mês" valor={<span className={saldo < 0 ? "neg" : "pos"}>{moeda(saldo)}</span>} foot="Entradas menos o custo líquido" cor={saldo < 0 ? "#b42318" : "#147d53"} />
        ) : (
          <Kpi label="Saldo do mês" valor={<span className="muted">sem entradas</span>} foot="A aba deste mês não registra entradas" cor="#a1a1aa" />
        )}
        <Kpi label="Rescisões no mês" valor={moeda(atual.rescisoes)} foot="TRCT + multa do FGTS" cor="#986400" />
      </div>

      {d.avisos.length > 0 && (
        <div className="card" style={{ marginBottom: 14, borderColor: "#f5c2bd" }}>
          <div className="card-head"><h2>Conferência da planilha</h2><span className="card-note">Totais recalculados linha a linha</span></div>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{d.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
          {d.totalPlanilha !== null && <p className="small muted" style={{ marginTop: 6 }}>Total do mês informado na planilha: {moeda(d.totalPlanilha)}.</p>}
        </div>
      )}

      <div className="grid grid-3" style={{ marginBottom: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Custo por grupo</h2></div>
          <table>
            <tbody>
              {GRUPOS.map((g) => {
                const v = atual.porGrupo[g] ?? 0;
                return (
                  <tr key={g}>
                    <td><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: COR_GRUPO[g], marginRight: 8 }} />{g}</td>
                    <td className="num">{moeda(v)}</td>
                    <td className="num muted small">{atual.bruto ? Math.round((v / atual.bruto) * 100) : 0}%</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr><td>Total</td><td className="num">{moeda(atual.bruto)}</td><td /></tr></tfoot>
          </table>
        </div>
        <div className="card span-2">
          <div className="card-head"><h2>Maiores custos do mês</h2></div>
          <Barras dados={maiores.map((i) => ({ nome: rotulo(i), total: i.remuneracao ?? 0 }))} cor="#0a7bb8" />
        </div>
      </div>

      {GRUPOS.map((g) => {
        const itens = d.itens.filter((i) => i.grupo === g);
        if (!itens.length) return null;
        return <TabelaGrupo key={g} grupo={g} itens={itens} />;
      })}

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head"><h2>Entradas do mês</h2></div>
          {d.entradas.length ? (
            <table>
              <tbody>{d.entradas.map((e) => <tr key={e.linha}><td>{e.descricao}</td><td className="num">{moeda(e.valor)}</td></tr>)}</tbody>
              <tfoot><tr><td>Total</td><td className="num">{moeda(atual.entradas)}</td></tr></tfoot>
            </table>
          ) : <p className="muted small">A aba deste mês não tem bloco de entradas.</p>}
        </div>
        <div className="card">
          <div className="card-head"><h2>Pendências anotadas</h2><span className="card-note">Observações escritas na planilha</span></div>
          {obs.length ? (
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {obs.map((i) => <li key={i.id}><b>{rotulo(i)}:</b> {i.observacao}</li>)}
            </ul>
          ) : <p className="muted small">Nenhuma anotação neste mês.</p>}
        </div>
      </div>
    </>
  );
}

const rotulo = (i: ItemFolha) => [i.funcao, i.nome].filter(Boolean).join(" · ") || `Linha ${i.linha}`;

function composicao(i: ItemFolha) {
  return Object.entries(i.componentes)
    .map(([k, v]) => `${COMPONENTES[k as keyof typeof COMPONENTES] ?? k} ${moeda(v)}`)
    .join(" · ");
}

function TabelaGrupo({ grupo, itens }: { grupo: string; itens: ItemFolha[] }) {
  const elenco = grupo === "Elenco";
  const tem = (f: (i: ItemFolha) => unknown) => itens.some((i) => f(i) !== null && f(i) !== undefined);
  const comp = elenco && itens.some((i) => Object.keys(i.componentes).length > 0);
  const cols = { desc: tem((i) => i.desconto), ant: tem((i) => i.antecipacao), pagar: tem((i) => i.a_pagar), resc: tem((i) => i.trct ?? i.multa_fgts) };
  const soma = (f: (i: ItemFolha) => number | null) => itens.reduce((a, i) => a + (f(i) ?? 0), 0);
  return (
    <div className="card table-wrap" style={{ marginBottom: 14 }}>
      <div className="card-head"><h2>{grupo}</h2><span className="card-note">{itens.length} linha(s)</span></div>
      <table>
        <thead>
          <tr>
            <th>{elenco ? "Posição" : grupo === "Outras despesas" ? "Despesa" : "Função"}</th>
            <th>{elenco ? "Atleta" : "Nome"}</th>
            <th className="num">Remuneração</th>
            {comp && <th>Composição</th>}
            {cols.desc && <th className="num">Desconto</th>}
            {cols.ant && <th className="num">Antecipação</th>}
            {cols.pagar && <th className="num">A pagar</th>}
            {cols.resc && <th className="num">Rescisão</th>}
            {elenco && <th>Contrato</th>}
          </tr>
        </thead>
        <tbody>
          {itens.map((i) => (
            <tr key={i.id}>
              <td>{i.funcao ?? "-"}{i.fora_do_total && <span className="badge badge-atencao" style={{ marginLeft: 6 }}>fora da tabela</span>}</td>
              <td className="ellipsis">{i.nome ?? <span className="muted">-</span>}{i.observacao && <div className="small muted">{i.observacao}</div>}</td>
              <td className="num">{i.remuneracao !== null ? moeda(i.remuneracao) : "-"}</td>
              {comp && <td className="small muted" style={{ maxWidth: 360 }}>{composicao(i) || "-"}</td>}
              {cols.desc && <td className="num">{i.desconto ? moeda(i.desconto) : ""}</td>}
              {cols.ant && <td className="num">{i.antecipacao ? moeda(i.antecipacao) : ""}</td>}
              {cols.pagar && <td className="num">{i.a_pagar !== null ? moeda(i.a_pagar) : ""}</td>}
              {cols.resc && <td className="num">{(i.trct ?? 0) + (i.multa_fgts ?? 0) ? moeda((i.trct ?? 0) + (i.multa_fgts ?? 0)) : ""}</td>}
              {elenco && <td className="small">{i.contrato ?? ""}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>Total conferido</td>
            <td className="num">{moeda(soma((i) => i.remuneracao))}</td>
            {comp && <td />}
            {cols.desc && <td className="num">{moeda(soma((i) => i.desconto))}</td>}
            {cols.ant && <td className="num">{moeda(soma((i) => i.antecipacao))}</td>}
            {cols.pagar && <td className="num">{moeda(soma((i) => i.a_pagar))}</td>}
            {cols.resc && <td className="num">{moeda(soma((i) => (i.trct ?? 0) + (i.multa_fgts ?? 0)))}</td>}
            {elenco && <td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
