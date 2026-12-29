import { ReferenciaNutricional } from "@/components/referencia-nutricional";
import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao } from "@/components/nutricao-forms";
import { data } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { OBJETIVOS } from "@/lib/nutricao/regras";
import { exigirArea } from "@/server/auth";
import { obterAtleta, saldoSuplementos } from "@/server/nutricao/acompanhamento";

export const metadata = { title: "Atleta: nutrição" };
const n1 = (v: number | null, u = "") => (v == null ? "-" : `${v.toLocaleString("pt-BR")}${u}`);
const FAIXA: Record<string, { nome: string; badge: string }> = { ok: { nome: "Adequada", badge: "badge-ok" }, atencao: { nome: "Atenção", badge: "badge-atencao" }, alerta: { nome: "Desidratação", badge: "badge-alerta" } };
const OK: Record<string, string> = { avaliacao: "Avaliação registrada.", plano: "Plano alimentar registrado (o anterior foi encerrado).", hidratacao: "Hidratação registrada.", dispensar: "Dispensação registrada: o estoque baixa na entrega." };

export default async function Atleta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("nutricao");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const a = await obterAtleta(u, id).catch(() => null);
  if (!a) notFound();
  const sp = await searchParams;
  const h = hojeBR().iso;
  const sup = a.pode_dispensar ? (await saldoSuplementos(u)).itens : [];
  const ativo = a.planos.find((p) => p.status === "ativo");
  const base = { atleta_id: String(a.id) };
  return (
    <>
      <PageHead titulo={a.nome} kicker={`${a.posicao ?? "sem posição"} · acompanhamento nutricional (dados individuais)`}><AtletaLink id={a.id} className="btn btn-ghost">Ficha do atleta</AtletaLink><Link className="btn btn-ghost" href="/nutricao/atletas">Voltar</Link></PageHead>
      <ReferenciaNutricional u={u} id={id}/>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}</p>}
      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card stack">
          <div className="card-head"><h2>Plano alimentar</h2>{ativo && <span className="badge badge-ok">{OBJETIVOS[ativo.objetivo]}</span>}</div>
          {ativo ? (
            <dl className="titulo-cab">
              <div><dt>Vigência</dt><dd>{data(ativo.inicio)}{ativo.fim ? ` a ${data(ativo.fim)}` : ""}</dd></div>
              <div><dt>Energia</dt><dd>{n1(ativo.kcal, " kcal")}</dd></div>
              <div><dt>Proteína / Carbo / Gordura</dt><dd>{n1(ativo.proteina_g)} / {n1(ativo.carboidrato_g)} / {n1(ativo.gordura_g)} g</dd></div>
              <div><dt>Hidratação</dt><dd>{n1(ativo.hidratacao_ml, " ml/dia")}</dd></div>
            </dl>
          ) : <p className="small muted">Sem plano ativo.</p>}
          {ativo?.orientacoes && <p className="small" style={{ whiteSpace: "pre-wrap" }}>{ativo.orientacoes}</p>}
          <details><summary className="btn btn-sm btn-ghost">Novo plano</summary>
            <div style={{ marginTop: 8 }}><FormAcao tipo="atleta" campos={{ ...base, acao: "plano", chave_envio: randomUUID() }} rotulo="Registrar plano">
              <div className="form-row">
                <label>Início<input type="date" name="inicio" required defaultValue={h} /></label><label>Fim<input type="date" name="fim" /></label>
                <label>Objetivo<select name="objetivo">{Object.entries(OBJETIVOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              </div>
              <div className="form-row">
                <label>kcal/dia<input name="kcal" inputMode="numeric" /></label><label>Proteína (g)<input name="proteina_g" inputMode="numeric" /></label>
                <label>Carboidrato (g)<input name="carboidrato_g" inputMode="numeric" /></label><label>Gordura (g)<input name="gordura_g" inputMode="numeric" /></label>
                <label>Água (ml/dia)<input name="hidratacao_ml" inputMode="numeric" /></label>
              </div>
              <label>Orientações<textarea name="orientacoes" rows={3} maxLength={8000} /></label>
            </FormAcao></div></details>
        </div>
        <div className="card stack table-wrap">
          <div className="card-head"><h2>Avaliações e composição corporal</h2></div>
          {a.avaliacoes.length ? <Acervo><table><thead><tr><th>Data</th><th className="num">Peso</th><th className="num">IMC</th><th className="num">% gordura</th><th className="num">M. magra</th><th className="num">M. muscular</th></tr></thead>
            <tbody>{a.avaliacoes.map((x) => <tr key={x.id}><td>{data(x.data)}<div className="small muted">{x.metodo ?? ""}</div></td><td className="num">{n1(x.peso_kg, " kg")}</td><td className="num">{n1(x.imc)}</td>
              <td className="num">{n1(x.gordura_pct, "%")}</td><td className="num">{n1(x.massa_magra_kg, " kg")}</td><td className="num">{n1(x.massa_muscular_kg, " kg")}</td></tr>)}</tbody></table></Acervo>
            : <p className="small muted">Sem avaliações.</p>}
          <details><summary className="btn btn-sm btn-ghost">Nova avaliação</summary>
            <div style={{ marginTop: 8 }}><FormAcao tipo="atleta" campos={{ ...base, acao: "avaliacao", chave_envio: randomUUID() }} rotulo="Registrar avaliação">
              <div className="form-row">
                <label>Data<input type="date" name="data" required defaultValue={h} max={h} /></label><label>Peso (kg)<input name="peso_kg" inputMode="decimal" /></label>
                <label>Estatura (cm)<input name="estatura_cm" inputMode="decimal" defaultValue={a.altura ? String(a.altura <= 3 ? a.altura * 100 : a.altura) : ""} /></label>
                <label>Método<select name="metodo"><option value="dobras">Dobras</option><option value="bioimpedancia">Bioimpedância</option><option value="dexa">DEXA</option><option value="outro">Outro</option></select></label>
              </div>
              <div className="form-row">
                <label>% gordura<input name="gordura_pct" inputMode="decimal" /></label><label>Massa magra (kg)<input name="massa_magra_kg" inputMode="decimal" /></label>
                <label>Massa muscular (kg)<input name="massa_muscular_kg" inputMode="decimal" /></label><label>Soma de dobras (mm)<input name="soma_dobras_mm" inputMode="decimal" /></label>
              </div>
              <label>Observação<input name="observacao" maxLength={2000} /></label>
            </FormAcao></div></details>
        </div>
      </div>
      <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Hidratação: peso pré e pós-treino</h2><span className="card-note">perda acima de 2% do peso indica desidratação; reposição sugerida 150% do perdido</span></div>
        {a.hidratacao.length ? <Acervo><table><thead><tr><th>Data</th><th>Sessão</th><th className="num">Pré</th><th className="num">Pós</th><th className="num">Perda</th><th className="num">Sudorese</th><th className="num">Repor</th><th>Situação</th></tr></thead>
          <tbody>{a.hidratacao.map((x) => <tr key={x.id}><td>{data(x.data)}</td><td>{x.sessao} · {x.duracao_min} min</td><td className="num">{n1(x.peso_pre_kg, " kg")}</td><td className="num">{n1(x.peso_pos_kg, " kg")}</td>
            <td className="num">{n1(x.perda_kg, " kg")} ({n1(x.perda_pct, "%")})</td><td className="num">{n1(x.taxa_sudorese_lh, " L/h")}</td><td className="num">{n1(x.repor_ml, " ml")}</td>
            <td><span className={`badge ${FAIXA[x.faixa].badge}`}>{FAIXA[x.faixa].nome}</span></td></tr>)}</tbody></table></Acervo>
          : <p className="small muted">Sem registros.</p>}
        <details><summary className="btn btn-sm btn-ghost">Registrar pesagem</summary>
          <div style={{ marginTop: 8 }}><FormAcao tipo="atleta" campos={{ ...base, acao: "hidratacao", chave_envio: randomUUID() }} rotulo="Registrar">
            <div className="form-row">
              <label>Data<input type="date" name="data" required defaultValue={h} /></label>
              <label>Sessão<select name="sessao"><option value="treino">Treino</option><option value="jogo">Jogo</option><option value="outro">Outro</option></select></label>
              <label>Duração (min)<input name="duracao_min" required inputMode="numeric" defaultValue="90" /></label>
            </div>
            <div className="form-row">
              <label>Peso pré (kg)<input name="peso_pre_kg" required inputMode="decimal" /></label><label>Peso pós (kg)<input name="peso_pos_kg" required inputMode="decimal" /></label>
              <label>Ingestão (ml)<input name="ingestao_ml" inputMode="numeric" defaultValue="0" /></label><label>Urina (ml)<input name="urina_ml" inputMode="numeric" defaultValue="0" /></label>
              <label>Cor da urina (1 a 8)<input name="cor_urina" inputMode="numeric" /></label>
            </div>
          </FormAcao></div></details>
      </div>
      {a.pode_dispensar && (
        <div className="card stack table-wrap">
          <div className="card-head"><h2>Suplementação</h2><Link className="card-note" href="/nutricao/suplementacao">saldo e entregas</Link></div>
          {a.dispensacoes.length ? <table><tbody>{a.dispensacoes.map((d) => <tr key={d.id}><td>{d.numero}</td><td>{d.item}</td><td className="num">{n1(d.quantidade)} {d.unidade}</td><td className="small">{d.posologia ?? ""}</td>
            <td>{d.status === "entregue" ? <span className="badge badge-ok">Entregue {d.entregue_em}</span> : d.status === "pendente" ? <span className="badge badge-atencao">A entregar</span> : <span className="badge badge-muted">Cancelada</span>}</td></tr>)}</tbody></table>
            : <p className="small muted">Nenhuma dispensação.</p>}
          {sup.length > 0 && <FormAcao tipo="suplemento" campos={{ acao: "dispensar", atleta_id: String(a.id), chave_envio: randomUUID(), volta: `/nutricao/atletas/${a.id}` }} rotulo="Registrar dispensação">
            <div className="form-row">
              <label style={{ gridColumn: "span 2" }}>Suplemento<select name="item_id" required defaultValue="">{[<option key="" value="" disabled>Escolha</option>, ...sup.map((s) => <option key={s.id} value={s.id}>{s.descricao} · saldo {n1(s.saldo_local)} {s.unidade}</option>)]}</select></label>
              <label>Quantidade<input name="quantidade" required inputMode="decimal" /></label><label>Posologia<input name="posologia" maxLength={300} placeholder="1 dose pós-treino" /></label>
            </div>
          </FormAcao>}
        </div>
      )}
    </>
  );
}
