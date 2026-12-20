import { ResumoGoiano } from "@/components/resumo-goiano";
import { Acervo } from "@/components/acervo";
import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import Link from "next/link";
import { Barras } from "@/components/graficos";
import { COR_GRUPO } from "@/lib/cores";
import { Kpi, PageHead, Vazio } from "@/components/ui";
import { GRUPOS, COMPONENTES } from "@/lib/folha/planilha";
import { ConfirmButton } from "@/components/confirm-button";
import { EntradaForm } from "@/components/folha-forms";
import { diferencaComposicao } from "@/lib/folha/edicao";
import { excluirEntradaAction, fecharMesAction } from "@/server/actions/folha";
import { mesCurto, mesLongo, moeda } from "@/lib/format";
import { exigirUsuario, podeEditar } from "@/server/auth";
import { detalheMes, resumoMeses, type ItemFolha } from "@/server/folha/consultas";

export const metadata = { title: "Folha e custos" };

export default async function Folha({ searchParams }: { searchParams: Promise<{ mes?: string; temporada?: string }> }) {
  const u = await exigirUsuario();
  if(!await podeLegado(u))redirecionarLegado("/financeiro/executivo");
  const sp = await searchParams;
  const temporada = await temporadaFinanceira(sp);
  const meses = await resumoMeses(temporada.ano);
  const abrirMes = `/folha/novo-mes?temporada=${temporada.ano}`;
  if (!meses.length)
    return (
      <>
        <PageHead titulo="Folha e custos" kicker="Custo mensal de pessoal e despesas fixas" />
        <SeletorTemporada base="/folha" temporada={temporada} />
      <ResumoGoiano usuario={u} ano={temporada.ano} />
        <Vazio titulo="Sem folha mensal registrada neste exercício">
          {temporada.ano===2027&&<p>A projeção trimestral do Goiano é gerencial. Registre a folha mensal somente após conferir os vínculos e os valores individuais.</p>}
          {podeEditar(u) && <div className="toolbar"><Link className="btn" href={abrirMes}>Abrir o primeiro mês</Link><Link className="btn btn-ghost" href={`/importar?temporada=${temporada.ano}`}>Importar planilha</Link></div>}
        </Vazio>
      </>
    );
  const atual = meses.find((m) => m.competencia === sp.mes) ?? meses[meses.length - 1];
  const d = (await detalheMes(atual.competencia))!;
  const editor = podeEditar(u);
  const editavel = editor && !d.fechado;
  const liquido = atual.bruto - atual.descontos;
  const saldo = atual.entradas - liquido;
  const obs = d.itens.filter((i) => i.observacao);
  const maiores = [...d.itens].filter((i) => i.remuneracao).sort((a, b) => (b.remuneracao ?? 0) - (a.remuneracao ?? 0)).slice(0, 10);

  return (
    <>
      <PageHead titulo="Folha e custos" kicker={`${mesLongo(atual.competencia)} · ${d.origem === "portal" ? "lançado no portal" : "importado da planilha antiga"}`}>
        {editor && <Link className="btn btn-ghost" href={abrirMes}>Abrir mês</Link>}
        <Link className="btn btn-ghost" href={`/indicadores?mes=${atual.competencia}`}>Indicadores do mês</Link>
        <a className="btn" href={`/api/pdf/mes?mes=${atual.competencia}`} target="_blank" rel="noopener">PDF do mês</a>
      </PageHead>
      <SeletorTemporada base="/folha" temporada={temporada} />
      <ResumoGoiano usuario={u} ano={temporada.ano} />
      <div className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        {meses.map((m) => (
          <Link key={m.competencia} className="chip" aria-current={m.competencia === atual.competencia ? "true" : undefined} href={`/folha?mes=${m.competencia}`}>
            {mesCurto(m.competencia)}{m.fechado ? " · fechado" : ""}
          </Link>
        ))}
      </div>

      <div className="card mes-status" style={{ marginBottom: 14, padding: 12 }}>
        {d.fechado ? (
          <span className="badge badge-ok">Mês fechado{d.fechadoEm ? ` em ${d.fechadoEm}` : ""}{d.fechadoPor ? ` por ${d.fechadoPor}` : ""}</span>
        ) : (
          <span className="badge badge-atencao">Mês aberto para lançamentos</span>
        )}
        <span className="small muted">
          {d.fechado ? "Os números deste mês estão travados. Para corrigir, o administrador reabre o mês." : "Tudo é calculado pelo portal a partir das linhas. Ao terminar, feche o mês para travar os números."}
        </span>
        {editor && (
          <form action={fecharMesAction} style={{ marginLeft: "auto" }}>
            <input type="hidden" name="competencia" value={atual.competencia} />
            <input type="hidden" name="acao" value={d.fechado ? "reabrir" : "fechar"} />
            {d.fechado
              ? u.perfil === "admin" && <ConfirmButton className="btn btn-ghost btn-sm" mensagem="Reabrir o mês para alterações?">Reabrir mês</ConfirmButton>
              : <ConfirmButton className="btn btn-sm" mensagem="Fechar o mês? Depois disso só o administrador pode reabrir.">Fechar mês</ConfirmButton>}
          </form>
        )}
      </div>

      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <Kpi label="Custo do mês" valor={moeda(atual.bruto)} foot={atual.descontos ? `${moeda(liquido)} já tirando ${moeda(atual.descontos)} de descontos` : `${atual.pessoas} pessoas na folha`} cor="#0a7bb8" />
        <Kpi label="Entradas previstas" valor={moeda(atual.entradas)} foot={d.entradas.length ? `${d.entradas.length} fonte(s)` : "Nenhuma entrada lançada"} cor="#147d53" />
        {atual.entradas ? (
          <Kpi label="Saldo do mês" valor={<span className={saldo < 0 ? "neg" : "pos"}>{moeda(saldo)}</span>} foot="Entradas menos o custo líquido" cor={saldo < 0 ? "#b42318" : "#147d53"} />
        ) : (
          <Kpi label="Saldo do mês" valor={<span className="muted">sem entradas</span>} foot="Lance as entradas do mês para ver o saldo" cor="#a1a1aa" />
        )}
        <Kpi label="Rescisões no mês" valor={moeda(atual.rescisoes)} foot="TRCT + multa do FGTS" cor="#986400" />
      </div>

      {d.origem === "planilha" && d.avisos.length > 0 && (
        <details className="card small" style={{ marginBottom: 14 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>O que o portal ajustou ao importar a planilha deste mês ({d.avisos.length})</summary>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>{d.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
          <p className="muted" style={{ marginTop: 6 }}>Os valores do portal são os recalculados linha a linha; a planilha antiga não é mais a referência.</p>
        </details>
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
        if (!itens.length && !editavel) return null;
        return <TabelaGrupo key={g} grupo={g} itens={itens} competencia={atual.competencia} editavel={editavel} />;
      })}

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head"><h2>Entradas do mês</h2></div>
          {d.entradas.length ? (
            <table>
              <tbody>
                {d.entradas.map((e) => (
                  <tr key={e.id}>
                    <td>{e.descricao}</td><td className="num">{moeda(e.valor)}</td>
                    {editavel && (
                      <td className="linha-acoes">
                        <form action={excluirEntradaAction}><input type="hidden" name="id" value={e.id} /><ConfirmButton mensagem="Excluir esta entrada?">Excluir</ConfirmButton></form>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total</td><td className="num">{moeda(atual.entradas)}</td>{editavel && <td />}</tr></tfoot>
            </table>
          ) : <p className="muted small">Nenhuma entrada lançada neste mês.</p>}
          {editavel && <EntradaForm competencia={atual.competencia} />}
        </div>
        <div className="card">
          <div className="card-head"><h2>Pendências anotadas</h2><span className="card-note">Observações das linhas</span></div>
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

function TabelaGrupo({ grupo, itens, competencia, editavel }: { grupo: string; itens: ItemFolha[]; competencia: string; editavel: boolean }) {
  const elenco = grupo === "Elenco";
  const tem = (f: (i: ItemFolha) => unknown) => itens.some((i) => f(i) !== null && f(i) !== undefined);
  const comp = elenco && itens.some((i) => Object.keys(i.componentes).length > 0);
  const cols = { desc: tem((i) => i.desconto), ant: tem((i) => i.antecipacao), pagar: tem((i) => i.a_pagar), resc: tem((i) => i.trct ?? i.multa_fgts) };
  const soma = (f: (i: ItemFolha) => number | null) => itens.reduce((a, i) => a + (f(i) ?? 0), 0);
  return (
    <div className="card table-wrap" style={{ marginBottom: 14 }} id={grupo}>
      <div className="card-head">
        <h2>{grupo}</h2>
        <span className="toolbar">
          <span className="card-note">{itens.length} linha(s)</span>
          {editavel && <Link className="btn btn-sm" href={`/folha/linha/nova?mes=${competencia}&grupo=${encodeURIComponent(grupo)}`}>Adicionar linha</Link>}
        </span>
      </div>
      {!itens.length ? <p className="muted small">Nenhuma linha neste grupo.</p> : (
      <Acervo><table>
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
            {editavel && <th />}
          </tr>
        </thead>
        <tbody>
          {itens.map((i) => (
            <tr key={i.id}>
              <td>{i.funcao ?? "-"}{i.fora_do_total && <span className="badge badge-atencao" style={{ marginLeft: 6 }}>fora da tabela</span>}</td>
              <td className="ellipsis">{i.nome ?? <span className="muted">-</span>}{i.observacao && <div className="small muted">{i.observacao}</div>}</td>
              <td className="num">{i.remuneracao !== null ? moeda(i.remuneracao) : "-"}</td>
              {comp && (
                <td className="small muted" style={{ maxWidth: 360 }}>
                  {composicao(i) || "-"}
                  {diferencaComposicao(i.remuneracao, i.componentes) !== 0 && (
                    <div><span className="badge badge-atencao" title="A remuneração não é igual à soma das partes">partes somam {moeda((i.remuneracao ?? 0) - diferencaComposicao(i.remuneracao, i.componentes))} · dif. {moeda(diferencaComposicao(i.remuneracao, i.componentes))}</span></div>
                  )}
                </td>
              )}
              {cols.desc && <td className="num">{i.desconto ? moeda(i.desconto) : ""}</td>}
              {cols.ant && <td className="num">{i.antecipacao ? moeda(i.antecipacao) : ""}</td>}
              {cols.pagar && <td className="num">{i.a_pagar !== null ? moeda(i.a_pagar) : ""}</td>}
              {cols.resc && <td className="num">{(i.trct ?? 0) + (i.multa_fgts ?? 0) ? moeda((i.trct ?? 0) + (i.multa_fgts ?? 0)) : ""}</td>}
              {elenco && <td className="small">{i.contrato ?? ""}</td>}
              {editavel && <td className="linha-acoes"><Link className="btn btn-ghost btn-sm" href={`/folha/linha/${i.id}`}>Editar</Link></td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>Total calculado</td>
            <td className="num">{moeda(soma((i) => i.remuneracao))}</td>
            {comp && <td />}
            {cols.desc && <td className="num">{moeda(soma((i) => i.desconto))}</td>}
            {cols.ant && <td className="num">{moeda(soma((i) => i.antecipacao))}</td>}
            {cols.pagar && <td className="num">{moeda(soma((i) => i.a_pagar))}</td>}
            {cols.resc && <td className="num">{moeda(soma((i) => (i.trct ?? 0) + (i.multa_fgts ?? 0)))}</td>}
            {elenco && <td />}
            {editavel && <td />}
          </tr>
        </tfoot>
      </table></Acervo>
      )}
    </div>
  );
}
