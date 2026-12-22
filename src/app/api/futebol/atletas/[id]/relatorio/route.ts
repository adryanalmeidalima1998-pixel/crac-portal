import {usuarioAtual,registrar} from "@/server/auth";
import {ficha360} from "@/server/futebol/ficha-360";
import {idAtletaValido} from "@/lib/futebol/ficha-atleta";
import {data,moeda,mesLongo} from "@/lib/format";
import {PARTICIPACOES} from "@/lib/futebol/ficha-360";
import {SITUACOES} from "@/lib/saude/disponibilidade";
import {REFEICOES,OBJETIVOS} from "@/lib/nutricao/regras";
import {atualizarFormularioCrac} from "@/server/fisiologia/formulario-crac";
import {bemEstarDoAtleta} from "@/server/fisiologia/bemestar";
import {jsPDF} from "jspdf";
import autoTable from "jspdf-autotable";
export const runtime="nodejs";
const v=(x:number|null|undefined)=>x==null?"—":moeda(x),n=(x:unknown)=>x==null?"—":String(x);
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const u=await usuarioAtual(),id=Number((await params).id);if(!u||u.trocar_senha||!idAtletaValido(id))return new Response("Sem acesso",{status:403});
 const sp=new URL(req.url).searchParams,d=await ficha360(u,id,{temporada:sp.get("temporada")??undefined,mes:sp.get("mes")??undefined});if(!d)return new Response("Não encontrado",{status:404});
 const a=d.atleta,p=d.permissoes,k=d.stats,doc=new jsPDF({unit:"mm",format:"a4"});let y=32;
 const header=()=>{doc.setFillColor(11,37,69);doc.rect(0,0,210,24,"F");doc.setTextColor(255);doc.setFontSize(16);doc.setFont("helvetica","bold");doc.text("CRAC | FICHA DO ATLETA",12,11);doc.setFontSize(9);doc.setFont("helvetica","normal");doc.text("Temporada "+d.ano+" · "+mesLongo(d.mes)+" · Uso interno",12,18);doc.setTextColor(17,43,62)};header();
 const sec=(titulo:string,head:string[],body:(string|number)[][],vazio="Nenhum registro para a referência.")=>{
  if(y>249){doc.addPage();header();y=32}
  doc.setFont("helvetica","bold");doc.setFontSize(11);doc.text(titulo,12,y);y+=4;
  autoTable(doc,{startY:y,head:[head],body:body.length?body:[[vazio,...head.slice(1).map(()=> "")]],theme:"grid",styles:{fontSize:8,cellPadding:2,overflow:"linebreak"},headStyles:{fillColor:[13,71,112]},margin:{top:30,left:12,right:12,bottom:14},didDrawPage:()=>header()});
  y=(doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+9;
 };
 sec("Identificação",["Campo","Registro"],[["Atleta",a.nome],["ID / posição","#"+a.id+" · "+n(a.posicao)],["Nascimento / pé dominante",n(a.data_nascimento?data(a.data_nascimento):null)+" · "+n(a.pe_dominante)],["Altura / peso",n(a.altura)+" / "+n(a.peso)],["Contrato até",n(a.contrato_fim?data(a.contrato_fim):null)],["Equipe atual",n(a.atual?.equipe)],["Disponibilidade atual",d.disp?SITUACOES[d.disp.situacao]:"—"]]);
 sec("Desempenho",["Indicador","Registro"],[["Minutagem registrada na temporada",n(k.temporadaMin)],["Jogos disputados / titularidades",d.jogos?.length?k.temporadaJogos+" / "+k.temporadaTitulares:"—"],["Gols / assistências",n(k.gols)+" / "+n(k.assistencias)],["Cobertura mensal",d.esperados!==null&&d.jogos!==null?k.registrados+"/"+k.esperados:"—"]]);
 sec("Participações",["Data","Adversário","Situação","Min","Gols","Assist."],(d.jogos??[]).map(x=>[data(x.data),x.adversario,PARTICIPACOES[x.situacao],x.minutos,n(x.gols),n(x.assistencias)]),d.jogos===null?"Fonte indisponível.":"Sem minutagem cadastrada.");
 if(p.custo){sec("Financeiro — remuneração registrada e não custo contábil integral",["Indicador","Valor"],[["Remuneração do mês",v(k.remun)],["Remuneração vinculada da temporada",v(k.remuneracaoTemporada)],["Custo/minuto no mês (se cobertura completa)",v(k.custoMinuto)],["Custo/partida no mês (se cobertura completa)",v(k.custoJogo)],["Auxílio moradia",v(k.componentes.moradia)],["Custo atribuído de refeições (insumos do mês)",v(d.custoRefeicoes)],["Custo de suplementos entregues no mês",v(d.custoSuplementos)]]);
 sec("Folha — linhas vinculadas",["Competência","Remuneração","A pagar","Status"],(d.folhas??[]).map(x=>[mesLongo(x.mes),v(x.remuneracao),v(x.a_pagar),x.fechado?"Fechado":"Aberto"]));}
 if(a.ve_contratos)sec("Contratos",["Número","Tipo","Vigência","Valor","Status"],a.contratos.map(x=>[x.numero,x.tipo,data(x.vigencia_inicio)+" a "+n(x.vigencia_fim?data(x.vigencia_fim):null),v(x.valor_total),x.status]));
 if(p.dm){sec("DM — casos em acompanhamento",["Diagnóstico","Status","Entrada","Retorno","Conduta"],(d.saude??[]).map(x=>[n(x.diagnostico),n(x.status),data(x.data_entrada)||"—",data(x.previsao_retorno)||"—",n(x.conduta)]));sec("DM — histórico na temporada",["Diagnóstico","Entrada","Alta","Dias fora","Conduta"],(d.hist??[]).map(x=>[n(x.diagnostico),data(x.data_entrada)||"—",data(x.data_alta)||"—",n(x.dias_fora),n(x.conduta)]));sec("DM — atendimentos",["Data","Tipo","Queixa","HD","Observações"],(d.logs??[]).map(x=>[data(x.data)||"—",n(x.tipo_trabalho),n(x.local_queixa),n(x.hd),n(x.observacoes)]));}
 if(p.fis){await atualizarFormularioCrac(u).catch(()=>null);const b=await bemEstarDoAtleta(u,id,28).catch(()=>null);sec("Bem-estar e PSE (últimos 28 dias)",["Data","Nota","PSE","Minutos","Carga"],(b??[]).map(x=>[data(x.data),n(x.nota),n(x.pse),n(x.minutos),n(x.carga)]),b===null?"Fonte indisponível.":"Sem respostas.");sec("GPS",["Data","Sessão","Dist. (m)","HSR (m)","Sprint (m)","Vel. máx."],(d.gps??[]).map(x=>[data(x.data),x.titulo??x.tipo,x.distancia,x.hsr,x.sprint,x.vel_max]));}
 if(p.custo)sec("Refeições — rateio dos insumos por porção",["Data","Refeição","Porções","R$/porção","Atribuído"],(d.refeicoes??[]).map(x=>[data(x.data),REFEICOES[x.tipo as keyof typeof REFEICOES]??x.tipo,x.porcoes,v(x.porcao),v(x.atribuido)]));
 if(p.nut){sec("Planos nutricionais",["Objetivo","Início","Fim","Situação"],(d.planos??[]).map(x=>[OBJETIVOS[x.objetivo as keyof typeof OBJETIVOS]??x.objetivo,data(x.inicio),data(x.fim)||"—",x.status]));sec("Hidratação",["Data","Sessão","Pré (kg)","Pós (kg)","Ingestão (ml)","Cor da urina"],(d.hidratacao??[]).map(x=>[data(x.data),x.sessao,x.peso_pre_kg,x.peso_pos_kg,x.ingestao_ml,n(x.cor_urina)]));sec("Suplementos",["Data","Item","Quantidade","Situação",...(p.custo?["Custo"]:[])],(d.sup??[]).map(x=>[data(x.data),x.item,x.quantidade+" "+x.unidade,x.status,...(p.custo?[v(x.custo)]:[])]));sec("Avaliações nutricionais",["Data","Peso (kg)","Estatura (cm)","Gordura (%)","Massa magra","Massa muscular"],(d.avaliacoes??[]).map(x=>[data(x.data),n(x.peso_kg),n(x.estatura_cm),n(x.gordura_pct),n(x.massa_magra_kg),n(x.massa_muscular_kg)]));}
 if(p.alojamento)sec("Alojamento",["Unidade","Quarto","Entrada","Saída"],(d.alojamento??[]).map(x=>[x.unidade,x.quarto,data(x.inicio),data(x.fim)||"Em aberto"]));
 if(p.kits)sec("Materiais entregues",["Data","Item","Quantidade","Uso","Devolvido"],(d.kits??[]).map(x=>[data(x.data),x.item,x.quantidade+" "+x.unidade,x.uso,x.devolvida+" "+x.unidade]));
 sec("Vínculos",["Equipe","Temporada","Início","Fim"],a.vinculos.map(x=>[x.equipe,x.temporada,data(x.inicio),data(x.fim)||"Em aberto"]));
 const pages=doc.getNumberOfPages();for(let i=1;i<=pages;i++){doc.setPage(i);doc.setTextColor(100);doc.setFontSize(8);doc.text("Confidencial · CRAC · "+i+"/"+pages,12,289)}
 await registrar(u.id,"futebol.ficha.exportar",String(id),{temporada:d.ano,mes:d.mes}).catch(()=>{});
 return new Response(doc.output("arraybuffer"),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="CRAC-atleta-'+id+'-'+d.ano+'.pdf"',"Cache-Control":"private, no-store"}});
}
