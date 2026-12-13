import { AtletaLink } from "@/components/atleta-link";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { BemEstarForm, FormFis, ImportarPlanilhaForm } from "@/components/fisiologia-forms";
import { RespostasPreCrac } from "@/components/bem-estar-crac";
import { data } from "@/lib/format";
import { FAIXAS, somarDias } from "@/lib/fisiologia/regras";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { elencoAtivo, equipesFis, podeFis } from "@/server/fisiologia/comum";
import { bemEstarDoDia, type LinhaDia } from "@/server/fisiologia/bemestar";
import { atualizarFormularioCrac } from "@/server/fisiologia/formulario-crac";
import { disponibilidade } from "@/server/saude/disponibilidade";
import { resumoBemEstar } from "@/lib/fisiologia/painel-bem-estar";
import { PainelBemEstar } from "@/components/painel-bem-estar";

export const metadata = { title: "Bem-estar e PSE" };
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const OK: Record<string, string> = { registrado: "Resposta registrada.", importada: "Planilha importada.", ja: "Planilha já importada.", descartada: "Prévia descartada." };
const v = (x: number | null | undefined) => x == null ? "—" : x.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function RespostasPre({ linha }: { linha: LinhaDia }) {
  if (linha.pre?.crac) return <RespostasPreCrac p={linha.pre.crac} />;
  const { pre, pos } = linha;
  return [
    pre?.sono != null && `Sono ${v(pre.sono)}/10`,
    pre?.horas_sono != null && `${v(pre.horas_sono)} h de sono`,
    pre?.recuperacao != null && `Recuperação ${v(pre.recuperacao)}/10`,
    pre?.urina != null && `Cor da urina ${v(pre.urina)}/8`,
    pre?.dor != null && `Dor ${v(pre.dor)}/10`,
    pre?.dor_local || pos?.dor_local, pre?.gastro,
    (pre?.peso ?? pos?.peso) != null && `${v(pre?.peso ?? pos?.peso)} kg`,
  ].filter(Boolean).join(" · ") || "—";
}

export default async function BemEstar({ searchParams }: { searchParams: Promise<{ data?: string; equipe?: string; ok?: string; n?: string; status?: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const sp = await searchParams;
  const hoje = hojeBR().iso;
  const dia = sp.data && DIA.test(sp.data) && !Number.isNaN(Date.parse(sp.data)) && new Date(sp.data).toISOString().slice(0, 10) === sp.data ? sp.data : hoje;
  const equipes = await equipesFis(u);
  const equipe = equipes.some((e) => e.id === sp.equipe) ? sp.equipe! : null;
  const detalhe = podeFis(u, "bem_estar");
  const importa = podeFis(u, "importar");
  const [estado, atletas] = await Promise.all([atualizarFormularioCrac(u), detalhe ? elencoAtivo(u) : Promise.resolve([])]);
  const [linhas, roster] = await Promise.all([bemEstarDoDia(u,dia,equipe),dia===hoje?disponibilidade(u,{equipe}).catch(()=>null):Promise.resolve(null)]);
  const elegiveis=roster?.filter(a=>a.situacao!=="indisponivel")??null;
  const resumo=resumoBemEstar(linhas,elegiveis?.map(a=>a.atleta_id)??null,detalhe);
  const statusValidos=["todos","respondidos","sem-pre","apto","atencao","critico","pos"];
  const filtro=statusValidos.includes(sp.status??"")&&!(sp.status==="sem-pre"&&dia!==hoje)?sp.status!:"todos";
  const ids=new Set(linhas.map(l=>l.atleta_id));
  const semRegistro: LinhaDia[]=(elegiveis??[]).filter(a=>!ids.has(a.atleta_id)).map(a=>({atleta_id:a.atleta_id,nome:a.nome,equipe:a.equipe,pre:null,pos:null}));
  const todos=[...linhas,...semRegistro];
  const elegiveisIds=new Set(elegiveis?.map(a=>a.atleta_id)??[]);
  const visiveis=todos.filter(l=>filtro==="todos"||filtro==="respondidos"&&l.pre!=null||filtro==="sem-pre"&&!l.pre&&elegiveisIds.has(l.atleta_id)||filtro==="pos"&&l.pos!=null||l.pre?.faixa===filtro);
  const q = (d: string) => `/fisiologia/bem-estar?data=${d}${equipe ? `&equipe=${equipe}` : ""}`;
  return (
    <div className="stack">
      <PageHead titulo="Bem-estar e PSE" kicker={data(dia)}>
        <Link className="btn btn-ghost btn-sm" href={q(somarDias(dia, -1))}>Dia anterior</Link>
        <Link className="btn btn-ghost btn-sm" href={q(hoje)}>Hoje</Link>
        {dia < hoje && <Link className="btn btn-ghost btn-sm" href={q(somarDias(dia, 1))}>Próximo dia</Link>}
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success">{OK[sp.ok]}{sp.ok === "importada" && sp.n ? ` ${sp.n} respostas gravadas.` : ""}</p>}
      {estado && <section className="card stack" aria-labelledby="fonte-bem-estar">
        <div className="card-head" style={{ marginBottom: 0 }}>
          <h2 id="fonte-bem-estar">Formulário do CRAC</h2>
          {importa && <FormFis campos={{ acao: "atualizar_formulario_crac", data: dia, equipe: equipe || "" }} rotulo="Atualizar respostas" inline />}
        </div>
        {estado.erro ? <p className="small" role="status">A planilha está temporariamente indisponível. Últimas respostas sincronizadas mantidas.</p> : (
          <p className="small muted">
            {estado.respostas ? `${estado.respostas} respostas na planilha` : "A planilha ainda está sem respostas"}
            {estado.sincronizado_em && ` · Conferida em ${estado.sincronizado_em}`}
          </p>
        )}
        {estado.sem_vinculo.length > 0 && (
          <details>
            <summary className="small">Nomes sem cadastro único no Profissional ({estado.sem_vinculo.length})</summary>
            <p className="small muted">Confira se o nome no Elenco é o mesmo do formulário.</p>
            <ul className="small">{estado.sem_vinculo.map((n) => <li key={n}>{n}</li>)}</ul>
          </details>
        )}
        {(estado.invalidas > 0 || estado.incompletas > 0) && <p className="small muted">{estado.invalidas} linhas inválidas · {estado.incompletas} respostas incompletas</p>}
      </section>}
      <form action="/fisiologia/bem-estar" className="toolbar">
        <label>Data<input type="date" name="data" max={hoje} defaultValue={dia} required /></label>
        {equipes.length > 1 && <label>Equipe<select name="equipe" defaultValue={equipe ?? ""}>
          <option value="">Minhas equipes</option>
          {equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
        </select></label>}
        <button className="btn btn-ghost btn-sm">Ver dia</button>
      </form>
      <PainelBemEstar r={resumo} href={q(dia)} detalhe={detalhe} hoje={dia===hoje} filtro={filtro}/>
      {!visiveis.length ? <Vazio titulo="Nenhum registro para este filtro" /> : (
        <div className="card table-wrap"><table>
          <thead><tr><th>Atleta</th><th>Prontidão</th>
            {detalhe && <th>Respostas do pré</th>}
            <th className="num">PSE</th><th className="num">Minutos</th><th className="num">Carga (UA)</th></tr></thead>
          <tbody>{visiveis.map((l) => (
            <tr key={l.atleta_id} data-atleta={l.atleta_id}>
              <td><AtletaLink id={l.atleta_id}>{l.nome}</AtletaLink><div className="small muted">{l.equipe ?? ""}</div></td>
              <td>{l.pre?.faixa ? <span className={`disp faixa-${l.pre.faixa}`}>{FAIXAS[l.pre.faixa]} · {Math.round(l.pre.nota! * 100)}%</span> : <span className="small muted">{l.pre ? "Pré incompleto" : "Sem pré"}</span>}</td>
              {detalhe && <td className="small"><RespostasPre linha={l} /></td>}
              <td className="num">{v(l.pos?.pse)}</td><td className="num">{v(l.pos?.duracao_min)}</td><td className="num">{v(l.pos?.carga)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {detalhe && <details className="card">
        <summary>Registro manual e arquivos anteriores</summary>
        <div className="grid grid-2" style={{ marginTop: 14 }}>
          <div className="stack"><h2>Registrar resposta</h2><BemEstarForm atletas={atletas} data={dia} /></div>
          {importa && <div className="stack"><h2>Importar arquivo anterior (CSV)</h2><ImportarPlanilhaForm /></div>}
        </div>
      </details>}
      {estado && <p className="small muted">No formulário do CRAC, a prontidão é a média dos cinco indicadores de 1 a 5. Carga da sessão = PSE × minutos.</p>}
    </div>
  );
}
