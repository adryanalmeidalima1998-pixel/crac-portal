"use client";
import Link from "next/link";
import { useMemo,useState } from "react";
import { Users,Search,LayoutGrid,Table2,Map as MapIcon,ChevronRight } from "lucide-react";
import { FIELD_SLOTS,roleOf } from "@/lib/futebol/campograma";
import { urlFotoAtleta } from "@/lib/futebol/fotos";
import { data } from "@/lib/format";
import { SITUACOES,type Situacao } from "@/lib/saude/disponibilidade";
import type { AtletaElenco } from "@/server/futebol/elenco";
import s from "./elenco-profissional.module.css";
type D={atleta_id:number;situacao:Situacao;previsao_retorno:string|null};
const grupos=[{id:"GOL",label:"Goleiros"},{id:"ZAG",label:"Zagueiros"},{id:"LAT",label:"Laterais"},{id:"VOL",label:"Volantes"},{id:"MED",label:"Médios"},{id:"MEIA",label:"Meias ofensivos"},{id:"EXT",label:"Extremos"},{id:"CA",label:"Centroavantes"},{id:"outros",label:"Outras posições"}];
const campo=[["CA"],["EE","MEIA","ED"],["ME","VOL","MD"],["LE","ZE","ZD","LD"],["GOL"]];
const norm=(x:string)=>x.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const alt=(n:number|null)=>n==null?"—":(n>3?n/100:n).toFixed(2)+" m";
function Foto({a,pequena=false}:{a:AtletaElenco;pequena?:boolean}){const foto=urlFotoAtleta(a.foto_id);return <span className={pequena?s.fotoPequena:s.foto}>{foto?<img src={foto} alt="" loading="lazy"/>:<Users size={pequena?15:23} aria-hidden/>}</span>}
const estados = {disponivel:"Disponível",restrito:"Com restrição",acompanhamento:"Em acompanhamento",conferir:"A conferir",ausente:"Sem vínculo no boletim"};
type Informe = {atualizado:string;defasado:boolean;linhas:{id:number;estado:keyof typeof estados}[]};
export function ElencoProfissional({atletas,disponibilidade,temporada,atual,fisio,erroFisio}:{fisio?:Informe|null;erroFisio?:boolean;atletas:AtletaElenco[];disponibilidade:D[];temporada:number;atual:boolean}){
 const [busca,setBusca]=useState(""),[grupo,setGrupo]=useState("todos"),[tipo,setTipo]=useState<"cards"|"campo"|"tabela">("cards"),[status,setStatus]=useState("todos");
 const disp=useMemo(()=>new Map(disponibilidade.map(d=>[d.atleta_id,d])),[disponibilidade]);
 const [filtro,setFiltro]=useState("todos");
 const informe=useMemo(()=>new Map(fisio?.linhas.map(x=>[x.id,x.estado])),[fisio]);
 const estado=(id:number)=>informe.get(id)??"ausente";
 const href=(a:AtletaElenco)=>"/futebol/atletas/"+a.id+"?temporada="+temporada;
 const papel=(a:AtletaElenco)=>roleOf(a.posicao).role??"outros";
 const l=atletas.filter(a=>(!fisio||filtro==="todos"||estado(a.id)===filtro)&&(grupo==="todos"||papel(a)===grupo)&&(!busca.trim()||norm(a.nome+" "+(a.posicao??"")+" "+(a.numero??"")).includes(norm(busca.trim())))&&(status==="todos"||disp.get(a.id)?.situacao===status));
 const dm=(a:AtletaElenco)=>{const d=disp.get(a.id);return a.encerrado?<small className="badge badge-muted">Vínculo encerrado</small>:d?<small className={"disp disp-"+d.situacao}>DM · {SITUACOES[d.situacao]}</small>:<small className="badge badge-muted">{a.ativo?"Sem situação registrada":"Inativo"}</small>};
 const badge=(a:AtletaElenco)=><>{dm(a)}{fisio&&!a.encerrado&&<small className={s.fisio} data-estado={estado(a.id)}>Fisio · {estados[estado(a.id)]}</small>}</>;
 return <div className={s.page}>
  <div className={s.kpis}><div><small>Total de atletas</small><b>{atletas.length}</b></div><div><small>Disponíveis no DM</small><b>{atual?disponibilidade.filter(d=>d.situacao==="disponivel").length:"—"}</b></div><div><small>Restrição no DM</small><b>{atual?disponibilidade.filter(d=>d.situacao==="restrito").length:"—"}</b></div><div><small>Indisponíveis no DM</small><b>{atual?disponibilidade.filter(d=>d.situacao==="indisponivel").length:"—"}</b></div></div>
  {erroFisio && <p role="status">Boletim da Fisioterapia indisponível no momento.</p>}
  {fisio && <div className={s.informe}>
    <Link href="/saude/disponibilidade#fisioterapia">Fisioterapia · {informe.size} de {atletas.length} vinculados</Link>
    <small>{fisio.atualizado}{fisio.defasado && " · Confirmar atualização"}</small>
    <select aria-label="Fisioterapia" value={filtro} onChange={e=>setFiltro(e.target.value)}>
      <option value="todos">Todo o elenco</option>
      {Object.entries(estados).map(([k,v])=><option key={k} value={k}>{v} ({atletas.filter(a=>estado(a.id)===k).length})</option>)}
    </select>
  </div>}
  <div className={s.controls}><label className={s.busca}><Search size={17}/><input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Buscar atleta, posição ou camisa" aria-label="Buscar atleta"/></label>{atual&&<select aria-label="Disponibilidade" value={status} onChange={e=>setStatus(e.target.value)}><option value="todos">Todas as situações</option>{Object.entries(SITUACOES).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select>}
    <div className={s.views}>{([["cards","Cards",LayoutGrid],["campo","Campinho",MapIcon],["tabela","Tabela",Table2]] as const).map(([id,label,I])=><button key={id} type="button" aria-pressed={tipo===id} onClick={()=>setTipo(id)}><I size={15} aria-hidden/>{label}</button>)}</div></div>
  <div className={s.filtros}><button type="button" aria-pressed={grupo==="todos"} onClick={()=>setGrupo("todos")}>Todos <b>{atletas.length}</b></button>{grupos.filter(g=>atletas.some(a=>papel(a)===g.id)).map(g=><button key={g.id} type="button" aria-pressed={grupo===g.id} onClick={()=>setGrupo(g.id)}>{g.label} <b>{atletas.filter(a=>papel(a)===g.id).length}</b></button>)}</div>
  {!l.length?<div className={s.vazio}>Nenhum atleta corresponde aos filtros.</div>:tipo==="cards"?grupos.filter(g=>l.some(a=>papel(a)===g.id)).map(g=><section key={g.id}><h2 className={s.grupo}>{g.label} <small>{l.filter(a=>papel(a)===g.id).length}</small></h2><div className={s.cards}>{l.filter(a=>papel(a)===g.id).map(a=><Link key={a.id} href={href(a)} className={s.card}><div className={s.ident}><Foto a={a}/><div><strong>{a.nome}</strong><small>{a.posicao??"Sem posição"}{a.idade!=null?" · "+a.idade+" anos":""}</small>{badge(a)}</div><ChevronRight size={17}/></div><div className={s.dados}><div><small>Altura</small><b>{alt(a.altura)}</b></div><div><small>Peso</small><b>{a.peso!=null?a.peso+" kg":"—"}</b></div><div><small>Pé</small><b>{a.pe_dominante??"—"}</b></div></div><div className={s.rodape}><span>Contrato até</span><b>{a.contrato_fim?data(a.contrato_fim):"Não informado"}</b></div><div className={s.ver}>Ver ficha do atleta <ChevronRight size={13}/></div></Link>)}</div></section>):tipo==="campo"?<section><div className={s.campo}><div className={s.meio}/><div className={s.areaCima}/><div className={s.areaBaixo}/>{campo.map((row,i)=><div className={s.linhaCampo} key={i}>{row.map(slot=>{const n=FIELD_SLOTS.find(x=>x.id===slot)!;return <div className={s.posicao} key={slot}><h3>{n.label}</h3>{l.filter(a=>a.slot===slot).map(a=><Link href={href(a)} key={a.id} className={s.nomeCampo}><Foto a={a} pequena/><span>{a.nome}</span>{disp.get(a.id)?.situacao==="indisponivel"&&<i className={s.indisponivel} title="Indisponível"/>}</Link>)}{!l.some(a=>a.slot===slot)&&<small>—</small>}</div>})}</div>)}</div><p className={s.nota}>Distribuição por posição cadastrada; não representa escalação titular. Selecione um atleta para abrir a ficha.</p>{l.some(a=>!a.slot)&&<div className={s.cards}>{l.filter(a=>!a.slot).map(a=><Link className={s.card} key={a.id} href={href(a)}>{a.nome} · Sem posição definida</Link>)}</div>}</section>:<div className="card table-wrap"><table><thead><tr><th>Atleta</th><th>Posição</th><th>Idade</th><th>Pé</th><th>Disponibilidade</th><th>Contrato</th></tr></thead><tbody>{l.map(a=><tr key={a.id}><td><Link className={s.nomeTabela} href={href(a)}><Foto pequena a={a}/>{a.nome}</Link></td><td>{a.posicao??"—"}</td><td>{a.idade??"—"}</td><td>{a.pe_dominante??"—"}</td><td>{badge(a)}</td><td>{a.contrato_fim?data(a.contrato_fim):"—"}</td></tr>)}</tbody></table></div>}
 </div>
}
