import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { BemEstarForm, ImportarPlanilhaForm } from "@/components/fisiologia-forms";
import { data } from "@/lib/format";
import { FAIXAS, somarDias } from "@/lib/fisiologia/regras";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { elencoAtivo, equipesFis, podeFis } from "@/server/fisiologia/comum";
import { bemEstarDoDia } from "@/server/fisiologia/bemestar";

export const metadata = { title: "Bem-estar e PSE" };
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const OK: Record<string, string> = { registrado: "Resposta registrada.", importada: "Planilha importada.", ja: "Esta planilha já tinha sido importada: nada foi duplicado.", descartada: "Prévia descartada." };
const v = (x: number | null | undefined, s = "") => (x == null ? "" : `${x.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}${s}`);

/**
 * Bem-estar pré-treino e PSE pós-treino do dia, com a nota e as faixas do Guarani. Fisiologia, saúde e
 * administrador veem cada resposta; comissão e executivo, só a nota, a faixa, a PSE e a carga.
 */
export default async function BemEstar({ searchParams }: { searchParams: Promise<{ data?: string; equipe?: string; ok?: string; n?: string }> }) {
  const u = await exigirArea("fisiologia");
  if (!podeFis(u, "fisiologia")) notFound();
  const sp = await searchParams;
  const hoje = hojeBR().iso;
  const dia = sp.data && DIA.test(sp.data) ? sp.data : hoje;
  const equipes = await equipesFis(u);
  const equipe = equipes.some((e) => e.id === sp.equipe) ? sp.equipe! : null;
  const detalhe = podeFis(u, "bem_estar");
  const [linhas, atletas] = await Promise.all([bemEstarDoDia(u, dia, equipe), detalhe ? elencoAtivo(u) : Promise.resolve([])]);
  const q = (d: string) => `/fisiologia/bem-estar?data=${d}${equipe ? `&equipe=${equipe}` : ""}`;
  return (
    <>
      <PageHead titulo="Bem-estar e PSE" kicker={data(dia)}>
        <Link className="btn btn-ghost btn-sm" href={q(somarDias(dia, -1))}>Dia anterior</Link>
        {dia < hoje && <Link className="btn btn-ghost btn-sm" href={q(somarDias(dia, 1))}>Próximo dia</Link>}
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success">{OK[sp.ok]}{sp.ok === "importada" && sp.n ? ` ${sp.n} respostas gravadas.` : ""}</p>}
      {equipes.length > 1 && (
        <div className="toolbar">
          <Link className="chip" aria-current={!equipe ? "true" : undefined} href={`/fisiologia/bem-estar?data=${dia}`}>Todas</Link>
          {equipes.map((e) => <Link key={e.id} className="chip" aria-current={equipe === e.id ? "true" : undefined} href={`/fisiologia/bem-estar?data=${dia}&equipe=${e.id}`}>{e.nome}</Link>)}
        </div>
      )}
      {!linhas.length ? <Vazio titulo="Sem respostas neste dia" /> : (
        <div className="card"><div className="table-wrap"><table>
          <thead><tr><th>Atleta</th><th>Bem-estar</th><th className="num">Nota</th>
            {detalhe && <><th className="num">Sono</th><th className="num">Horas</th><th className="num">Recup.</th><th className="num">Urina</th><th className="num">Dor</th><th>Local / sintomas</th><th className="num">Peso</th></>}
            <th className="num">PSE</th><th className="num">Min</th><th className="num">Carga (UA)</th></tr></thead>
          <tbody>{linhas.map((l) => (
            <tr key={l.atleta_id} data-atleta={l.atleta_id}>
              <td><Link href={`/fisiologia/atletas/${l.atleta_id}`}>{l.nome}</Link><div className="small muted">{l.equipe ?? ""}</div></td>
              <td>{l.pre ? <span className={`disp faixa-${l.pre.faixa}`}>{FAIXAS[l.pre.faixa]}</span> : <span className="small muted">sem resposta</span>}</td>
              <td className="num">{l.pre ? `${Math.round(l.pre.nota * 100)}%` : ""}</td>
              {detalhe && <>
                <td className="num">{v(l.pre?.sono)}</td><td className="num">{v(l.pre?.horas_sono, "h")}</td><td className="num">{v(l.pre?.recuperacao)}</td><td className="num">{v(l.pre?.urina)}</td>
                <td className="num">{v(l.pre?.dor ?? l.pos?.dor)}</td><td className="small">{[l.pre?.dor_local ?? l.pos?.dor_local, l.pre?.gastro && !/^n[aã]o$/i.test(l.pre.gastro) ? `GI: ${l.pre.gastro}` : null].filter(Boolean).join(" · ")}</td>
                <td className="num">{v(l.pre?.peso ?? l.pos?.peso)}</td>
              </>}
              <td className="num">{v(l.pos?.pse)}</td><td className="num">{v(l.pos?.duracao_min)}</td><td className="num">{v(l.pos?.carga)}</td>
            </tr>
          ))}</tbody>
        </table></div></div>
      )}
      {detalhe && (
        <div className="grid grid-2">
          <div className="card stack"><div className="card-head"><h2>Registrar resposta</h2></div><BemEstarForm atletas={atletas} data={dia} /></div>
          {podeFis(u, "importar") && (
            <div className="card stack"><div className="card-head"><h2>Importar a planilha do formulário</h2></div>
              <p className="small muted">Mesmo modelo do formulário do Guarani (Google Forms exportado em CSV): pré-treino com a coluna Atletas e pós-treino com Atleta e a PSE. Só arquivo enviado aqui: nenhuma planilha externa fica ligada ao portal.</p>
              <ImportarPlanilhaForm />
            </div>
          )}
        </div>
      )}
      <p className="small muted">Nota de bem-estar: média de sono, horas dormidas (até 9), recuperação, cor da urina e dor. Apto a partir de 70%, atenção de 45% a 70% (ou recuperação abaixo de 7), crítico abaixo de 45%. Carga = PSE x minutos.</p>
    </>
  );
}
