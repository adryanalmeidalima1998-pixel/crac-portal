import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao } from "@/components/nutricao-forms";
import { data } from "@/lib/format";
import { CATEGORIAS_FICHA, PUBLICOS, REFEICOES, STATUS_CARDAPIO } from "@/lib/nutricao/regras";
import { exigirArea } from "@/server/auth";
import { obterCardapio } from "@/server/nutricao/cardapios";

export const metadata = { title: "Cardápio" };
const q = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const ACAO: Record<string, string> = { criar: "Criou", editar: "Alterou", publicar: "Publicou", despublicar: "Voltou para rascunho", cancelar: "Cancelou" };

export default async function Cardapio({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("nutricao");
  const k = await obterCardapio(u, (await params).id);
  if (!k) notFound();
  const sp = await searchParams;
  return (
    <>
      <PageHead titulo={`${PUBLICOS[k.publico]} · ${data(k.data)}`} kicker={`Cardápio${k.publicado_em ? ` publicado em ${k.publicado_em}` : ""}`}>
        <Link className="btn btn-ghost" href="/nutricao/cardapios">Voltar</Link>
        {k.status === "publicado" && <Link className="btn btn-ghost" href={`/nutricao/cozinha?data=${k.data}`}>Operação da cozinha</Link>}
        {k.pode_editar && <Link className="btn btn-ghost" href={`/nutricao/cardapios/${k.id}/editar`}>Editar</Link>}
      </PageHead>
      {sp.ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{sp.ok === "publicado" ? "Cardápio publicado: a cozinha já vê." : "Registrado."}</p>}
      <div className="card stack" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Situação</h2><span className={`badge ${STATUS_CARDAPIO[k.status].badge}`}>{STATUS_CARDAPIO[k.status].nome}</span></div>
        {k.observacao && <p className="small">{k.observacao}</p>}
        {k.pode_editar && (
          <div className="toolbar">
            {k.status === "rascunho" && <FormAcao tipo="cardapio" campos={{ id: k.id, para: "publicado" }} rotulo="Publicar para a cozinha" inline />}
            {k.status === "publicado" && <FormAcao tipo="cardapio" campos={{ id: k.id, para: "rascunho" }} rotulo="Voltar para rascunho" inline />}
            <details><summary className="btn btn-sm btn-ghost">Cancelar cardápio</summary>
              <div style={{ marginTop: 8 }}><FormAcao tipo="cardapio" campos={{ id: k.id, para: "cancelado" }} rotulo="Confirmar cancelamento" perigo>
                <input name="motivo" required minLength={5} maxLength={500} placeholder="Motivo" aria-label="Motivo" /></FormAcao></div></details>
          </div>
        )}
      </div>
      {k.refeicoes.map((r) => (
        <div key={r.id} className="card stack table-wrap" style={{ marginBottom: 14 }}>
          <div className="card-head"><h2>{REFEICOES[r.tipo]}{r.horario ? ` · ${r.horario}` : ""}</h2><span className="card-note">{r.porcoes_previstas} porções previstas{r.confirmada ? " · preparo confirmado" : ""}</span></div>
          <p className="small">{r.preparos.map((p) => `${p.ficha} (${CATEGORIAS_FICHA[p.categoria].toLowerCase()}, ${p.porcoes} porções)`).join(" · ")}</p>
          <Acervo><table><thead><tr><th>Ingrediente</th><th className="num">Necessidade</th></tr></thead>
            <tbody>{r.ingredientes.map((i) => <tr key={i.item_id}><td>{i.descricao} <span className="small muted">{i.codigo}</span></td><td className="num">{q(i.previsto)} {i.unidade}</td></tr>)}</tbody></table></Acervo>
        </div>
      ))}
      {k.historico.length > 0 && <div className="card"><div className="card-head"><h2>Histórico</h2></div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{k.historico.map((h, n) => <li key={n}>{h.quando} · {h.usuario ?? "sistema"} · {ACAO[h.acao] ?? h.acao}{h.detalhes.motivo ? `: ${String(h.detalhes.motivo)}` : ""}</li>)}</ul></div>}
    </>
  );
}
