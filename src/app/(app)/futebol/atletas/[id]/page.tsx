import { ReferenciaNutricional } from "@/components/referencia-nutricional";
import { BoletimAtleta } from "@/components/boletim-fisio";
import { Acervo } from "@/components/acervo";
import {FichaAtleta360} from "@/components/ficha-atleta-360";
import {ficha360} from "@/server/futebol/ficha-360";
import Link from "next/link";
import { temporadaAtual } from "@/server/configuracao";
import { notFound } from "next/navigation";
import { HistoricoBemEstar } from "@/components/bem-estar-crac";
import { PageHead } from "@/components/ui";
import { FormAcao } from "@/components/futebol-forms";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { STATUS_CONTRATO, type StatusContrato } from "@/lib/juridico/contratos";
import { MOTIVOS, type Motivo } from "@/lib/futebol/regras";
import { idAtletaValido } from "@/lib/futebol/ficha-atleta";
import { urlFotoAtleta } from "@/lib/futebol/fotos";
import { permite } from "@/lib/permissoes";
import { exigirLogin } from "@/server/auth";
import { query } from "@/server/db";
import { identidadeAtleta } from "@/server/futebol/ficha-atleta";
import { podeSaude } from "@/server/saude/disponibilidade";
import { bemEstarDoAtleta } from "@/server/fisiologia/bemestar";
import { podeRH } from "@/lib/rh";
import { alojamentoAtleta } from "@/server/alojamento";
import { atualizarFormularioCrac } from "@/server/fisiologia/formulario-crac";

export const metadata = { title: "Atleta" };
const OK: Record<string, string> = { mover: "Movimentação registrada: o vínculo anterior foi encerrado e o novo aberto, no mesmo cadastro.", contrato: "Contrato vinculado.", parceiro: "Cadastro de parceiro atualizado." };

function Retrato({ fotoId }: { fotoId: number | null }) {
  const foto = urlFotoAtleta(fotoId);
  return foto && <img src={foto} alt="" width={64} height={64} style={{ objectFit: "cover", objectPosition: "top", borderRadius: "50%" }} />;
}

export default async function Atleta({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; temporada?:string; mes?:string }> }) {
  const u = await exigirLogin();
  const id = Number((await params).id);
  if (!idAtletaValido(id)) notFound();
  const sp = await searchParams;
  const ficha=await ficha360(u,id,sp);
  const a = ficha?.atleta;
  const veNutricao = permite(u.perfil, "nut.nutricao", "individual");
  const veEstoque = permite(u.perfil, "est.estoque", "ver");
  const veFisiologia = podeSaude(u, "fisiologia");
  if (!a) {
    const registro = await identidadeAtleta(u, id);
    if (!registro) notFound();
    const atual = permite(u.perfil, "fut.futebol", "ver");
    return (
      <>
        <PageHead titulo={registro.nome} kicker={[`Atleta #${id}`, registro.posicao].filter(Boolean).join(" · ")}>
          {!atual && veFisiologia && <Link className="btn btn-ghost" href={`/fisiologia/atletas/${id}`}>Fisiologia</Link>}
          {veNutricao && <Link className="btn btn-ghost" href={`/nutricao/atletas/${id}`}>Acompanhamento nutricional</Link>}
          {veEstoque && <Link className="btn btn-ghost" href={`/estoque/gestao?atleta=${id}`}>Kits e entregas</Link>}
          {podeSaude(u, "clinico") && <Link className="btn btn-ghost" href={`/saude/tratamentos?atleta=${id}`}>Tratamentos do DM</Link>}
        </PageHead>
        {(!sp.temporada || sp.temporada === String(await temporadaAtual())) && <><BoletimAtleta u={u} id={id}/><ReferenciaNutricional u={u} id={id}/></>}
        {registro.foto_id && <div className="card"><Retrato fotoId={registro.foto_id} /></div>}
      </>
    );
  }
  const h = hojeBR().iso;
  const temporada = await temporadaAtual();
  const [parceiros, bem, alojamento] = await Promise.all([
    a.pode_mover ? query<{ id: string; nome: string }>("SELECT id, nome FROM parceiros WHERE ativo AND 'atleta' = ANY(papeis) ORDER BY nome") : [],
    veFisiologia ? atualizarFormularioCrac(u).catch(()=>null).then(() => bemEstarDoAtleta(u, a.id)).catch(()=>[]) : [],
    podeRH(u.perfil)?alojamentoAtleta(u,a.id).catch(()=>null):null,
  ]);
  return (
    <>
      {ficha&&<FichaAtleta360 d={ficha}>{ficha.ano===temporada && <><BoletimAtleta u={u} id={id}/><ReferenciaNutricional u={u} id={id}/></>}</FichaAtleta360>}
      <div className="toolbar" id="cadastro-atleta" style={{marginBottom:14,scrollMarginTop:90}}>
        {veNutricao && <Link className="btn btn-ghost" href={"/nutricao/atletas/"+id}>Acompanhamento nutricional</Link>}
        {veEstoque && <Link className="btn btn-ghost" href={"/estoque/gestao?atleta="+id}>Kits e entregas</Link>}
        {veFisiologia && <Link className="btn btn-ghost" href={"/fisiologia/atletas/"+id}>Fisiologia completa</Link>}
      </div>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}</p>}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><div className="toolbar"><Retrato fotoId={a.foto_id} /><h2>Cadastro</h2></div><span className={`badge ${a.ativo ? "badge-ok" : "badge-muted"}`}>{a.ativo ? "Ativo" : "Inativo"}</span></div>
        <dl className="titulo-cab">
          <div><dt>Nascimento</dt><dd>{a.data_nascimento ? data(a.data_nascimento) : "-"}</dd></div>
          <div><dt>Pé dominante</dt><dd>{a.pe_dominante ?? "-"}</dd></div>
          <div><dt>Altura / peso</dt><dd>{a.altura ?? "-"} / {a.peso ?? "-"}</dd></div>
          <div><dt>Contrato (cadastro)</dt><dd>{a.contrato_inicio ? data(a.contrato_inicio) : "-"} a {a.contrato_fim ? data(a.contrato_fim) : "-"}</dd></div>
          <div><dt>Cadastro de parceiros</dt><dd>{a.parceiro ?? "não vinculado"}</dd></div>
        </dl>
        <p className="small muted" style={{ marginTop: 8 }}>O cadastro é o mesmo do Elenco: mudar de equipe não cria outro atleta.</p>
      </div>

      {veFisiologia && (
        <section id="bemestar-atleta" className="card stack" style={{ marginBottom: 14,scrollMarginTop:90 }}>
          <div className="card-head"><h2>Bem-estar e PSE</h2><Link className="small" href={`/fisiologia/atletas/${a.id}`}>Abrir Fisiologia do atleta</Link></div>
          <HistoricoBemEstar linhas={bem} detalhe={podeSaude(u, "bem_estar_ver")} />
        </section>
      )}

      <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Equipes e temporadas</h2><span className="card-note">histórico de vínculos</span></div>
        <Acervo><table><thead><tr><th>Equipe</th><th>Temporada</th><th>Início</th><th>Fim</th><th>Motivo</th><th>Registrado por</th></tr></thead>
          <tbody>{a.vinculos.map((v) => (
            <tr key={v.id}><td>{v.equipe} <span className="small muted">{v.tipo === "base" ? "base" : "profissional"}</span></td><td>{v.temporada}</td><td>{data(v.inicio)}</td>
              <td>{v.fim ? data(v.fim) : <span className="badge badge-ok">atual</span>}</td><td>{MOTIVOS[v.motivo as Motivo] ?? v.motivo}{v.observacao ? <div className="small muted">{v.observacao}</div> : null}</td><td className="small">{v.usuario ?? "-"}</td></tr>
          ))}</tbody></table></Acervo>
        {a.pode_mover && a.equipes.length > 0 && (
          <FormAcao campos={{ acao: "mover", atleta_id: String(a.id) }} chave rotulo={a.atual?.tipo === "base" ? "Registrar (promoção ao Profissional sai como promoção)" : "Registrar movimentação"}>
            <div className="form-row">
              <label>Nova equipe<select name="equipe_id" required defaultValue={a.equipes.find((e) => e.tipo === "profissional" && e.id !== a.atual?.equipe_id)?.id ?? ""}>
                <option value="" disabled>Escolha</option>{a.equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}{e.id === a.atual?.equipe_id ? " (atual)" : ""}</option>)}</select></label>
              <label>Temporada<input name="temporada" inputMode="numeric" defaultValue={temporada} required /></label>
              <label>A partir de<input type="date" name="data" defaultValue={h} required /></label>
              <label>Observação<input name="observacao" maxLength={500} placeholder="Ex.: subiu após o Goiano Sub-20" /><span className="small" style={{ color: "var(--warning)" }}>Dor ou queixa não vai aqui: este campo é visível a toda a comissão. Registre no DM (Mapa de Dor e Ficha) ou em Fisiologia, Dor durante testes.</span></label>
            </div>
          </FormAcao>
        )}
      </div>

      {a.ve_contratos && (
        <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
          <div className="card-head"><h2>Contratos no Jurídico</h2></div>
          {a.contratos.length ? <table><tbody>{a.contratos.map((k) => (
            <tr key={k.id}><td><Link href={`/juridico/contratos/${k.id}`}>{k.numero}</Link></td><td>{k.tipo}</td><td>{data(k.vigencia_inicio)} a {k.vigencia_fim ? data(k.vigencia_fim) : "indeterminado"}</td>
              <td className="num">{moeda(k.valor_total)}</td><td><span className={`badge ${STATUS_CONTRATO[k.status as StatusContrato]?.badge}`}>{STATUS_CONTRATO[k.status as StatusContrato]?.nome}</span></td></tr>
          ))}</tbody></table> : <p className="small muted">Nenhum contrato ligado a este atleta.</p>}
          <div className="toolbar">
            {a.pode_minuta && <Link className="btn btn-sm" href={`/juridico/minutas/nova?atleta=${a.id}`}>Minuta de cessão de imagem</Link>}
            {a.pode_mover && a.contratosLivres.length > 0 && <FormAcao campos={{ acao: "vincular_contrato", atleta_id: String(a.id) }} inline rotulo="Vincular contrato existente">
              <select name="contrato_id" aria-label="Contrato">{a.contratosLivres.map((k) => <option key={k.id} value={k.id}>{k.numero} · {k.status}</option>)}</select></FormAcao>}
          </div>
          {a.pode_mover && <FormAcao campos={{ acao: "parceiro", atleta_id: String(a.id) }} inline rotulo="Salvar">
            <select name="parceiro_id" defaultValue={a.parceiro_id ?? ""} aria-label="Atleta no cadastro de parceiros"><option value="">Atleta no cadastro de parceiros: nenhum</option>{parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
          </FormAcao>}
          <p className="small muted">Para ser parte do contrato, o atleta precisa estar no cadastro de parceiros (Financeiro &gt; Parceiros, papel Atleta).</p>
        </div>
      )}
      {podeRH(u.perfil)&&<div id="alojamento-atleta" className="card" style={{marginBottom:14,scrollMarginTop:90}}><div className="card-head"><h2>Alojamento</h2><Link href="/rh/alojamento" className="btn btn-ghost btn-sm">Gerenciar alojamento</Link></div>{alojamento===null?<p className="small muted">Consulta indisponível.</p>:alojamento.length?<div className="table-wrap"><Acervo><table><thead><tr><th>Unidade</th><th>Quarto</th><th>Entrada</th><th>Saída exclusiva</th></tr></thead><tbody>{alojamento.map((x,i)=><tr key={i}><td>{x.unidade}</td><td>{x.quarto}</td><td>{data(x.inicio)}</td><td>{data(x.fim)||"Em aberto"}</td></tr>)}</tbody></table></Acervo></div>:<p className="small muted">Não há ocupação cadastrada. Isso não indica ausência de auxílio-moradia contratual.</p>}</div>}
      {a.historico.length > 0 && <div className="card"><div className="card-head"><h2>Histórico</h2></div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{a.historico.map((x, n) => <li key={n}>{x.quando} · {x.usuario ?? "sistema"} · {MOTIVOS[x.acao as Motivo] ?? x.acao.replace("_", " ")}{x.detalhes.de ? `: ${String(x.detalhes.de)} → ${String(x.detalhes.para)}` : x.detalhes.para ? `: ${String(x.detalhes.para)}` : ""}{x.detalhes.contrato ? ` ${String(x.detalhes.contrato)}` : ""}</li>)}</ul></div>}
    </>
  );
}
