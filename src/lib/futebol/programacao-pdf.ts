import { jsPDF } from "jspdf";
import { CATEGORIAS,NOMES_PERIODOS,horarioExibido, type DiaProgramacao,type ItemProgramacao,type Periodo } from "./programacao-semanal";
import { DIAS,ddmm } from "./microciclo";

/** A4 paisagem, sete cards. Excedentes continuam em folhas numeradas, sem cortes. */
export function gerarPdfProgramacao(dias:DiaProgramacao[],logo?:string){
 const doc=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"});
 const W=297,H=210,margin=8,gap=2.1,w=(W-margin*2-gap*6)/7,top=35,bottom=195;
 const navy=[11,37,69] as const,muted=[83,104,122] as const;
 const text=(s:string,x:number,y:number,size=8,bold=false,color:readonly[number,number,number]=navy)=>{doc.setFont("helvetica",bold?"bold":"normal");doc.setFontSize(size);doc.setTextColor(...color);doc.text(s,x,y);};
 const lines=(s:string,size:number,bold=false)=>{doc.setFont("helvetica",bold?"bold":"normal");doc.setFontSize(size);return doc.splitTextToSize(s,w-6.5) as string[];};
 const prepared=dias.map(d=>d.itens.map(i=>{
  const label=CATEGORIAS[i.tipo].label;
  const time=horarioExibido(i);
  const when=time?lines(time,8,true):[];
  const title=lines(i.titulo,8.3,true),local=i.local?lines(i.local,7.3):[],obs=i.observacao?lines(i.observacao,7.3):[];
  return {i,label,when,title,local,obs,h:5+when.length*3.2+title.length*3.3+(local.length+obs.length)*2.9+3};
 }));
 const offsets=dias.map(()=>0);
 const inicio=dias[0]?.data??"",fim=dias[6]?.data??"";
 let page=0;
 function header(){
  doc.setFillColor(11,37,69);doc.rect(0,0,W,27,"F");
  if(logo)doc.addImage(logo,"PNG",9,4,17,19,undefined,"FAST");
  text("CRAC  |  PROGRAMAÇÃO SEMANAL",logo?30:10,10.5,18,true,[255,255,255]);
  text("DEPARTAMENTO DE FUTEBOL PROFISSIONAL",logo?30:10,18,9,false,[202,230,246]);
  text(ddmm(inicio)+" a "+ddmm(fim)+"/"+fim.slice(0,4),W-58,10.5,13,true,[255,255,255]);
  text("USO INTERNO · HORÁRIO DE BRASÍLIA",W-75,18,8,false,[202,230,246]);
  text(page===1?"Planejamento da semana · Treinos, jogos e rotina operacional":"Continuação da programação semanal",margin,31,8,false,muted);
 }
 do{
  if(page)doc.addPage();page++;header();
  for(let j=0;j<7;j++){
   const x=margin+j*(w+gap),d=dias[j],rows=prepared[j]??[];
   doc.setDrawColor(211,222,232);doc.setFillColor(249,251,253);doc.roundedRect(x,top,w,bottom-top,2,2,"FD");
   doc.setFillColor(224,238,248);doc.roundedRect(x+0.5,top+0.5,w-1,14,1.5,1.5,"F");
   text(DIAS[j].toUpperCase(),x+3,top+5,8,true);text(ddmm(d?.data),x+3,top+11,13,true);
   let y=top+18;let periodo:Periodo|undefined;let shown=0;
   while(offsets[j]<rows.length){
    const r=rows[offsets[j]],newPeriod=r.i.periodo!==periodo,heading=newPeriod?5:0;
    if(y+heading+r.h>bottom-2)break;
    if(newPeriod){text(NOMES_PERIODOS[r.i.periodo].toUpperCase(),x+2,y+3,7.2,true,muted);y+=5;periodo=r.i.periodo;}
    doc.setFillColor(255,255,255);doc.setDrawColor(227,234,239);doc.roundedRect(x+1.4,y,w-2.8,r.h,1,1,"FD");
    doc.setFillColor(...CATEGORIAS[r.i.tipo].rgb);doc.rect(x+1.4,y,1.1,r.h,"F");
    let yy=y+3.5;text(r.label,x+3.4,yy,7.1,true,CATEGORIAS[r.i.tipo].rgb);
    for(const l of r.when){yy+=3.2;text(l,x+3.4,yy,8,true);}
    for(const l of r.title){yy+=3.3;text(l,x+3.4,yy,8.3,true);}
    for(const l of [...r.local,...r.obs]){yy+=2.9;text(l,x+3.4,yy,7.3,false,muted);}
    y+=r.h+1;offsets[j]++;shown++;
   }
   if(!rows.length&&page===1)text("Sem atividade",x+3,y+3,8,false,muted);
   else if(!shown&&offsets[j]===rows.length)text("Sem continuação",x+3,y+3,7.7,false,muted);
   if(offsets[j]<rows.length)text("Continua na próxima folha",x+2,bottom-0.9,6,false,muted);
  }
  if(page>500)throw Error("Programação excede o limite de impressão.");
 }while(prepared.some((rows,j)=>offsets[j]<rows.length));
 const n=doc.getNumberOfPages();for(let p=1;p<=n;p++){doc.setPage(p);text("CRAC · Programação sujeita a atualizações no Portal de Gestão",margin,H-7,8,false,muted);text(p+"/"+n,W-margin-8,H-7,8,true,muted);}
 return doc;
}
