import { Acervo } from "@/components/acervo";
import {FilaBanco} from "@/components/tesouraria"
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { filaDecisoes,historicoCentral } from "@/server/central-decisoes";
import { minhasPendencias } from "@/server/pendencias";
import { TIPOS_DECISAO,ROTULOS_DECISAO,podeCentral,type TipoDecisao } from "@/lib/central-decisoes";
import { moeda,data } from "@/lib/format";
import { FormDecisao } from "./form";
import s from "../executivo.module.css";
export const metadata={title:"Central de aprovações e decisões"};
export default async function Central({searchParams}:{searchParams:Promise<{tipo?:string;aba?:string;q?:string}>}){
 const u=await exigirLogin(); if(!podeCentral(u.perfil)) notFound();
 const sp=await searchParams;const aba=sp.aba==="historico"?"historico":sp.aba==="configuracao"?"configuracao":"fila";
 const [fila,hist,alertas]=await Promise.all([filaDecisoes(u),aba==="historico"?historicoCentral(u):Promise.resolve([]),minhasPendencias(u)]);
 const tipos=Object.entries(TIPOS_DECISAO) as [TipoDecisao,string][];
 const tipo=typeof sp.tipo==="string"&&Object.hasOwn(TIPOS_DECISAO,sp.tipo)?sp.tipo:"";
 const q=typeof sp.q==="string"?sp.q.trim().toLocaleLowerCase("pt-BR"):"";
 const lista=fila.itens.filter(i=>(aba==="configuracao"?i.tipo==="configuracao":i.tipo!=="configuracao")&&(!tipo||tipo===i.tipo)&&(!q||[i.numero,i.titulo,i.responsavel,i.detalhe].some(x=>x.toLocaleLowerCase("pt-BR").includes(q))));
 const op=fila.itens.filter(x=>x.tipo!=="configuracao"), config=fila.itens.filter(x=>x.tipo==="configuracao");
 return <div className={s.page}>
 <header className={s.hero}><div><small>CRAC · Governança</small><h1>Central de decisões</h1><p>Documentos dentro da sua alçada, decisões de implantação e histórico auditável.</p></div><Link className="btn btn-ghost" href="/">Voltar ao início</Link></header>
<FilaBanco u={u}/>
{aba==="fila"&&<Acervo lista grade nome="pendências">{alertas.filter(a=>a.id.startsWith("gov-")).map(a=><Link key={a.id} className="card aviso-decisao" href={a.href}><strong>{a.titulo}</strong><span>{a.detalhe}</span></Link>)}</Acervo>}
 <div className={s.metrics}>{tipos.map(([k,l])=><Link className={s.metric} key={k} href={k==="configuracao"?"/aprovacoes?aba=configuracao":"/aprovacoes?tipo="+k}><small>{l}</small><strong>{fila.falhas.includes(k)?"—":fila.itens.filter(x=>x.tipo===k).length}</strong><span>{k==="configuracao"?"Definições pendentes":"Aguardando sua decisão"}</span></Link>)}</div>
 {["presidencia","admin","financeiro","juridico"].includes(u.perfil)&&<div className="toolbar"><Link className="btn btn-ghost" href="/processos?tipo=pauta">Decisões da reunião</Link>{["presidencia","admin"].includes(u.perfil)&&<Link href="/processos?tipo=piloto">Validação operacional</Link>}</div>}
 <nav className={s.tabs}><Link className={aba==="fila"?s.active:""} href="/aprovacoes">Para decidir ({op.length})</Link><Link className={aba==="configuracao"?s.active:""} href="/aprovacoes?aba=configuracao">Definições do clube ({config.length})</Link><Link className={aba==="historico"?s.active:""} href="/aprovacoes?aba=historico">Histórico</Link></nav>
 {fila.falhas.length>0&&<p className="alert alert-error">Consulta incompleta: {fila.falhas.map(x=>TIPOS_DECISAO[x]).join(", ")}. Atualize a página para tentar novamente.</p>}
 <section className={s.panel}><div className={s.panelHead}><h2>{aba==="historico"?"Últimas 200 decisões registradas":aba==="configuracao"?"Definições de implantação":"Fila de aprovação"}</h2><span className="small muted">{aba==="configuracao"?"O registro documenta a decisão; não altera automaticamente parâmetros.":"Aprovação individual, sem autorizar documentos de outros usuários fora da alçada."}</span></div>
 <form className={s.filters} action="/aprovacoes"><input type="hidden" name="aba" value={aba}/>{aba!=="configuracao"&&<label>Tipo<select name="tipo" defaultValue={tipo}><option value="">Todos</option>{tipos.filter(([k])=>aba==="historico"||k!=="configuracao").map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>}<label>Buscar<input name="q" defaultValue={typeof sp.q==="string"?sp.q:""} placeholder="Documento, pessoa ou assunto"/></label><button className="btn">Filtrar</button><Link className="btn btn-ghost" href={"/aprovacoes?aba="+aba}>Limpar</Link></form>
 {aba==="historico"?<Acervo lista nome="decisões">{hist.filter(h=>(!tipo||h.tipo===tipo)&&(!q||[h.numero,h.usuario??"",h.motivo??""].some(x=>x.toLocaleLowerCase("pt-BR").includes(q)))).map(h=><article className={s.row} key={h.chave}><div><small>{TIPOS_DECISAO[h.tipo]} · {h.quando}</small><strong><Link href={h.href}>{h.numero}</Link></strong><p>{h.usuario??"Usuário não identificado"} · {h.motivo||"Sem observação"}</p></div><span className="badge badge-info">{ROTULOS_DECISAO[h.acao]??(h.acao==="assinar"?"Assinatura registrada":h.acao)}</span></article>)}{!hist.length&&<p className={s.empty}>Nenhuma decisão registrada.</p>}</Acervo>:<Acervo lista nome="itens">
 {lista.map(i=><article key={i.tipo+i.id} className={s.row}><div className={s.rowBody}><small>{TIPOS_DECISAO[i.tipo]} · {i.numero} · {i.entidade} {i.prioridade==="urgente"?" · URGENTE":""}</small><strong>{i.titulo}</strong><p>{i.detalhe}</p><small>{i.responsavel}{i.prazo?" · Data de referência "+data(i.prazo):""}</small>{i.valor!==null&&<b>{moeda(i.valor)}</b>}</div><div className={s.rowActions}><Link href={i.href} className="btn btn-ghost btn-sm">Conferir documento</Link>{i.tipo!=="configuracao"&&<FormDecisao tipo={i.tipo} id={i.id}/>}</div></article>)}
 {!lista.length&&<p className={s.empty}>{fila.falhas.length?"Nenhuma decisão nas fontes disponíveis.":"Nenhum item encontrado para estes filtros."}</p>}</Acervo>}
 </section>
 <section className={s.panel}><h2>Outras ações e alertas</h2><p className="small muted">Não fazem parte da fila de aprovações. A baixa financeira e o registro de assinaturas mantêm o fluxo próprio.</p><Acervo lista nome="alertas">{alertas.filter(p=>!["req-aprovar","ped-aprovar","jur-aprovar","est-autorizar"].includes(p.id)&&p.modulo!=="Configurações").map(p=><article className={s.row} key={p.id}><div><strong>{p.titulo}</strong><p>{p.detalhe}</p></div><Link className="btn btn-ghost btn-sm" href={p.href}>Abrir ({p.qtd})</Link></article>)}</Acervo><div className={s.filters}><Link className="btn btn-ghost" href="/financeiro/executivo">Gestão financeira</Link><Link className="btn btn-ghost" href="/juridico/contratos?status=aprovado">Assinaturas</Link></div></section>
 </div>;
}
