import "server-only";
import type { Usuario } from "./auth";
import { idsEntidades } from "./entidades";
import { query } from "./db";
import { listarTemporadas,temporadaAtual } from "./configuracao";
import { financeiroExecutivo } from "./finance/executivo";
import { filaDecisoes } from "./central-decisoes";
import { minhasPendencias } from "./pendencias";
import { listarOperacoes } from "./operacao-jogos";
import { minhasEquipes } from "./futebol/elenco";
import { agenda } from "./futebol/programacao";
import { disponibilidade } from "./saude/disponibilidade";
import { equipesFis } from "./fisiologia/comum";
import { CLUBE_ID } from "@/scouting/context";
import { listDatasets,listWatch,listReports } from "@/scouting/queries";
import { listarMontagens } from "./futebol/montagem";
import { painelCompras } from "./compras/gestao";
import { painelEstoque } from "./almoxarifado";
import { painelPropriedades } from "./patrimonio/imoveis";
import { listarContratos } from "./juridico/contratos";
import { painel as painelComercial } from "./comercial/crm";
import { listarCardapios } from "./nutricao/cardapios";
import { resumoRH } from "./rh";
import { lotacaoUnidades } from "./alojamento";
import { resumoComunicacao } from "./comunicacao";
import { podeCentral } from "@/lib/central-decisoes";
import { podeOperacao,resumoOperacao } from "@/lib/operacao-jogos";
import { podeRH,podeOcupacaoAgregada } from "@/lib/rh";
import { podeComunicacao,STATUS_CONTEUDO } from "@/lib/comunicacao";
import { permite,podeArea } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { addDias } from "@/lib/futebol/microciclo";
import { moeda,data } from "@/lib/format";
import type { RelatorioClube,SecaoClube,IndicadorClube } from "@/lib/relatorios-clube";
const i=(nome:string,valor:string|number|null,detalhe?:string):IndicadorClube=>({nome,valor:valor===null?"—":String(valor),detalhe});
const v=(n:number|null)=>n===null?"—":moeda(n);
export async function relatorioClube(u:Usuario,anoInput?:string,apenas?:string[]):Promise<RelatorioClube>{
 const [temporadas,atual,ents,todas]=await Promise.all([listarTemporadas(),temporadaAtual(),idsEntidades(u),query<{id:string;nome_curto:string}>("SELECT id,nome_curto FROM entidades")]);
 const t=temporadas.find(t=>String(t.ano)===anoInput)??temporadas.find(t=>t.ano===atual);const ano=t?.ano??atual,h=hojeBR().iso;
 const globais=todas.some(e=>e.nome_curto==="CRAC"&&ents.includes(e.id))&&todas.every(e=>ents.includes(e.id));
 const hoje="Posição em "+data(h),periodo="Temporada "+ano;
 const jobs:Promise<SecaoClube>[]=[];
 function add(id:string,titulo:string,href:string,referencia:string,perm:boolean,fn:()=>Promise<{indicadores:IndicadorClube[];notas?:string[]}>){
  if(!perm||(apenas&&!apenas.includes(id)))return;
  jobs.push((async()=>{try{return {id,titulo,href,referencia,...await fn()};}catch(e){console.error("[relatorio]",id,e instanceof Error?e.message:"falha");return {id,titulo,href,referencia,indicadores:[],indisponivel:true,notas:["Fonte indisponível; não foi possível apurar os indicadores."]};}})());
 }
 add("financeiro","Financeiro executivo","/financeiro/executivo?temporada="+ano,"Competência janeiro a dezembro de "+ano,permite(u.perfil,"fin.gerencial","ver"),async()=>{
 const d=await financeiroExecutivo(u,{temporada:String(ano)}),r=d.total,n=d.temDados;
 return {indicadores:[i("Receitas documentadas",n?v(r.receita):null),i("Despesas documentadas",n?v(r.despesa):null),i("Resultado gerencial",n?v(r.receita-r.despesa):null),i("Pedidos não faturados + previsões",n?v(r.comprometido+r.previsto):null),i("Orçamento cadastrado",v(r.orcado)),i("Orçamento disponível",r.orcado===null?null:v(r.orcado-r.despesa-r.comprometido-r.previsto)),i("Resultado de caixa",d.temCaixa?v(d.caixa.recebido-d.caixa.pago):null),i("Títulos a pagar vencidos",v(d.vencimentos.pagar[0]),"Posição atual"),i("Folha de pessoal registrada",d.folha?.length?v(d.folha.reduce((s,f)=>s+Object.entries(f.porGrupo).filter(([g])=>g!=="Outras despesas").reduce((a,[,x])=>a+x,0),0)):null)],
 notas:["Resultado documental gerencial, não DRE oficial. Folha é fonte separada, não somada novamente.",...(r.orcado===null?["Atenção: orçamento ainda não cadastrado neste exercício."]:r.orcado-r.despesa-r.comprometido-r.previsto<0?["Atenção: despesas e compromissos superam o orçamento cadastrado."]:[]),...(d.vencimentos.pagar[0]>0?["Prioridade: existem títulos a pagar vencidos; confira as obrigações antes de registrar novas despesas."]:[])]};
 });
 add("decisoes","Aprovações e decisões","/aprovacoes",hoje,podeCentral(u.perfil),async()=>{const f=await filaDecisoes(u);return {indicadores:[i("Requisições",f.falhas.includes("requisicao")?null:f.itens.filter(x=>x.tipo==="requisicao").length),i("Pedidos",f.falhas.includes("pedido")?null:f.itens.filter(x=>x.tipo==="pedido").length),i("Contratos",f.falhas.includes("contrato")?null:f.itens.filter(x=>x.tipo==="contrato").length),i("Inventários",f.falhas.includes("inventario")?null:f.itens.filter(x=>x.tipo==="inventario").length),i("Definições do clube",f.falhas.includes("configuracao")?null:f.itens.filter(x=>x.tipo==="configuracao").length)],notas:["Dentro da alçada do usuário."]};});
 add("futebol","Elenco e disponibilidade","/saude/disponibilidade",hoje,permite(u.perfil,"sau.saude","disponibilidade")&&permite(u.perfil,"fut.futebol","ver"),async()=>{
 const pro=(await minhasEquipes(u)).filter(e=>e.codigo==="PRO");
 if(!pro.length)return {indicadores:[],notas:["Equipe profissional não vinculada ao acesso."]};
 const a=[...new Map((await Promise.all(pro.map(e=>disponibilidade(u,{equipe:e.id})))).flat().map(x=>[x.atleta_id,x])).values()];
 return {indicadores:[i("Atletas profissionais ativos",a.length),i("Disponíveis",a.filter(x=>x.situacao==="disponivel").length),i("Com restrição",a.filter(x=>x.situacao==="restrito").length),i("Indisponíveis",a.filter(x=>x.situacao==="indisponivel").length)],notas:["Somente disponibilidade esportiva; sem prontuário ou dado clínico."]};
 });
 add("agenda","Agenda profissional","/futebol","Próximos 7 dias a partir de "+data(h),permite(u.perfil,"fut.futebol","ver"),async()=>{
 const pro=(await minhasEquipes(u)).find(e=>e.codigo==="PRO");if(!pro)return {indicadores:[],notas:["Equipe profissional não vinculada ao acesso."]};
 const a=await agenda(u,{equipe:pro.id,de:h,ate:addDias(h,7)});
 const jogos=a.jogos.filter(j=>j.status==="agendado"),sessoes=a.sessoes.filter(s=>s.status==="planejada");
 return {indicadores:[i("Jogos agendados",jogos.length),i("Sessões planejadas",sessoes.length)],notas:[...jogos.map(j=>data(j.data)+" "+(j.horario??"Horário a confirmar")+" · "+j.adversario),...sessoes.map(s=>data(s.data)+" "+(s.horario??"")+" · "+s.tipo+" · "+(s.local??"Local a confirmar"))].slice(0,30)};
 });
 add("montagem","Custo planejado do elenco","/futebol/montagem",periodo,permite(u.perfil,"fut.futebol","ver_montagem")&&globais,async()=>{
 const m=(await listarMontagens(u)).find(x=>x.temporada===ano&&!x.arquivado);return m?{indicadores:[i("Cenário",m.nome),i("Custo mensal estimado",v(m.resumo.total)),i("Vagas",m.resumo.atletas),i("Vagas sem valor",m.resumo.semValor),...m.resumo.porSetor.map(s=>i(s.setor,v(s.total)))],notas:["Estimativa do cenário, não folha real."]}:{indicadores:[],notas:["Nenhum cenário da temporada."]};
 });
 add("fisiologia","Fisiologia e carga","/fisiologia",periodo,permite(u.perfil,"sau.saude","fisiologia"),async()=>{
 const eq=await equipesFis(u);
 const ids=(await query<{id:string}>("SELECT id FROM fut_equipes WHERE id=ANY($1::uuid[]) AND entidade_id=ANY($2::uuid[]) AND codigo='PRO'",[eq.map(e=>e.id),ents])).map(e=>e.id);
 if(!ids.length)return {indicadores:[],notas:["Equipe profissional não vinculada ao seu acesso."]};
 const de=t?.inicio??ano+"-01-01",ate=t?.fim??ano+"-12-31";
 const [gps,bem]=await Promise.all([
 query<{sessoes:number;atletas:number}>("SELECT COUNT(DISTINCT s.id)::int sessoes,COUNT(DISTINCT g.atleta_id)::int atletas FROM fis_sessoes s LEFT JOIN fis_gps g ON g.sessao_id=s.id AND g.bloco='' WHERE s.equipe_id=ANY($1::uuid[]) AND s.data BETWEEN $2::date AND $3::date",[ids,de,ate]),
 query<{pre:number;pos:number}>("SELECT COUNT(*) FILTER(WHERE b.momento='pre')::int pre,COUNT(*) FILTER(WHERE b.momento='pos')::int pos FROM fis_bem_estar_consulta b WHERE b.data BETWEEN $2::date AND $3::date AND EXISTS(SELECT 1 FROM fut_vinculos v WHERE v.atleta_id=b.atleta_id AND v.equipe_id=ANY($1::uuid[]) AND v.inicio<=b.data AND (v.fim IS NULL OR v.fim>=b.data))",[ids,de,ate])
 ]);
 return {indicadores:[i("Sessões GPS importadas",gps[0].sessoes),i("Atletas com dados GPS",gps[0].atletas),i("Respostas pré-atividade",bem[0].pre),i("Respostas pós-atividade",bem[0].pos)],notas:["Contagem de registros existentes; não significa monitoramento ao vivo. Nenhuma resposta individual ou dado clínico é exibido."]};
 });
 add("scouting","Scouting e mercado","/scouting",hoje,podeArea(u.perfil,"scouting")&&globais,async()=>{
 const [d,w,r]=await Promise.all([listDatasets(CLUBE_ID),listWatch(CLUBE_ID),listReports(CLUBE_ID)]);
 return {indicadores:[i("Bases de competição/temporada",d.length),i("Registros disponíveis nas bases",d.reduce((n,x)=>n+x.rowCount,0)),i("Atletas monitorados",w.length),i("Pareceres registrados",r.length)],notas:["Registros de bases podem incluir a mesma pessoa em temporadas diferentes."]};
 });
 add("operacao","Operação de partidas","/operacao?temporada="+ano,periodo,podeOperacao(u.perfil),async()=>{
 const r=await listarOperacoes(u,String(ano)),j=r.jogos.filter(x=>x.status!=="cancelado"),a=j.flatMap(x=>x.tarefas),s=resumoOperacao(a);
 return {indicadores:[i("Jogos cadastrados",j.length),i("Operações iniciadas",j.filter(x=>x.aberto).length),i("Tarefas aplicáveis (seu escopo)",s.total),i("Tarefas concluídas",s.concluidas),i("Bloqueadas",s.bloqueadas),i("Progresso",s.total?s.pct+"%":null)],notas:[...(s.bloqueadas?["Prioridade: existem tarefas bloqueadas, confira os responsáveis."]:[]),...(j.some(x=>!x.aberto)?["Há partidas sem operação iniciada. Inicie os checklists necessários."]:[])]};
 });
 add("compras","Compras e abastecimento","/compras/gestao",hoje,permite(u.perfil,"cmp.pedidos","ver_todas"),async()=>{
 const c=await painelCompras(u,h.slice(0,7));return {indicadores:[i("Requisições para aprovar",c.pendencias.req_aprovar?.qtd??0),i("Pedidos aguardando aprovação",c.pendencias.ped_aprovar?.qtd??0),i("Pedidos atrasados",c.atrasados.length),i("Pedidos aprovados/enviados no mês",c.gasto.length?v(c.gasto.reduce((n,x)=>n+x.valor,0)):null)]};
 });
 add("estoque","Estoque e almoxarifado","/estoque/gestao",hoje,permite(u.perfil,"est.estoque","ver")&&globais,async()=>{const e=await painelEstoque(u);return {indicadores:[i("Itens do catálogo",e.itens.length),i("Valor registrado",e.itens.length?v(e.valorTotal):null),i("Abaixo do mínimo",e.abaixo.length),i("Inventários em aberto",e.inventarios.length)]};});
 add("juridico","Jurídico e contratos","/juridico/contratos",hoje,podeArea(u.perfil,"juridico"),async()=>{const j=await listarContratos(u,{});return {indicadores:[i("Contratos assinados/vigentes",j.filter(x=>x.situacao==="assinado"||x.situacao==="vigente").length),i("Minutas em revisão",j.filter(x=>x.status==="em_revisao").length),i("Minutas revisadas",j.filter(x=>x.status==="revisado").length),i("Assinaturas pendentes",j.filter(x=>x.status==="aprovado").length)]};});
 add("comercial","Comercial e patrocínios","/comercial",periodo,permite(u.perfil,"com.crm","ver"),async()=>{const c=await painelComercial(u,{de:t?.inicio??ano+"-01-01",ate:t?.fim??ano+"-12-31",temporada:ano});return {indicadores:[i("Oportunidades abertas",c.negociacao.qtd),i("Valor em negociação",c.negociacao.qtd?v(c.negociacao.valor):null),i("Contratado",c.contratos.length?v(c.contratado):null),i("A receber",c.aReceber.length?v(c.aReceberTotal):null),i("Recebido",c.recebido.length?v(c.recebidoTotal):null)]};});
 add("patrimonio","Patrimônio e imóveis","/patrimonio",hoje,permite(u.perfil,"pat.patrimonio","ver"),async()=>{const p=await painelPropriedades(u);return {indicadores:[i("Imóveis cadastrados",p.totais.imoveis),i("Manutenções abertas",p.kpi.manut_abertas),i("Manutenções atrasadas",p.kpi.manut_atrasadas),i("Locações vigentes",p.kpi.locacoes_vigentes)]};});
 add("rh","Recursos humanos","/rh",hoje,podeRH(u.perfil),async()=>{const r=await resumoRH(u,h);return {indicadores:[i("Colaboradores cadastrados",r.colaboradores),i("Com vínculo ativo",r.ativos),i("Documentos vencidos",r.docs_vencidos),i("Documentos a vencer",r.docs_vencendo),i("Escalas no dia",r.escalas)],notas:r.docs_vencidos?["Prioridade: regularize os documentos vencidos dos colaboradores ativos."]:[]};});
 add("alojamento","Alojamento e lotação",podeRH(u.perfil)?"/rh/alojamento":"/nutricao/cozinha",hoje,podeOcupacaoAgregada(u.perfil),async()=>{const a=await lotacaoUnidades(u,h);return {indicadores:[i("Unidades cadastradas",a.length),i("Capacidade",a.reduce((n,x)=>n+x.capacidade,0)),i("Ocupantes",a.reduce((n,x)=>n+x.ocupados,0)),...a.map(x=>i(x.unidade,x.ocupados+"/"+x.capacidade,"Ocupação/capacidade"))],notas:["A cozinha recebe apenas totais por unidade."]};});
 add("nutricao","Nutrição e refeitório","/nutricao/cozinha",hoje,permite(u.perfil,"nut.nutricao","ver")&&globais,async()=>{const n=await listarCardapios(u,{de:h,ate:h,status:"publicado"});return {indicadores:[i("Cardápios publicados no dia",n.length)]};});
 add("comunicacao","Comunicação e CRAC TV","/comercial/comunicacao?temporada="+ano,periodo,podeComunicacao(u.perfil),async()=>{const c=await resumoComunicacao(u,ano);return {indicadores:Object.entries(STATUS_CONTEUDO).map(([k,l])=>i(l,c.find(x=>x.status===k)?.n??0))};});
 add("alertas","Alertas do seu acesso","/#pendencias",hoje,true,async()=>{const p=[...await minhasPendencias(u)].sort((a,b)=>({alerta:0,atencao:1,info:2}[a.nivel])-({alerta:0,atencao:1,info:2}[b.nivel]));return {indicadores:p.map(x=>i(x.titulo,x.qtd,x.modulo)),notas:p.length?[]:["Nenhuma pendência identificada pelas fontes disponíveis."]};});
 return {ano,atual,hoje:h,temporadas:temporadas.map(t=>({ano:t.ano,nome:t.nome})),secoes:await Promise.all(jobs)};
}
