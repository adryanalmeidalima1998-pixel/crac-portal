import { usuarioAtual } from "@/server/auth";
import { relatorioClube } from "@/server/relatorios-clube";
import { data } from "@/lib/format";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
export const runtime="nodejs";
export async function GET(req:Request){
 const u=await usuarioAtual();if(!u||u.trocar_senha)return new Response("Sem acesso",{status:403});
 const sp=new URL(req.url).searchParams,d=await relatorioClube(u,sp.get("temporada")??undefined);
 if(sp.get("formato")==="xlsx"){
  const wb=XLSX.utils.book_new();const rows=[["CRAC · Relatório consolidado",d.ano],["Gerado em",data(d.hoje)],["Área","Referência","Indicador","Valor","Detalhe"],...d.secoes.flatMap(s=>[...s.indicadores.map(i=>[s.titulo,s.referencia,i.nome,i.valor,i.detalhe??""]),...(s.notas??[]).map(n=>[s.titulo,s.referencia,"Observação",n,""])])];const ws=XLSX.utils.aoa_to_sheet(rows);ws["!cols"]=[{wch:28},{wch:38},{wch:42},{wch:30},{wch:60}];XLSX.utils.book_append_sheet(wb,ws,"Consolidado");
  return new Response(new Uint8Array(XLSX.write(wb,{bookType:"xlsx",type:"buffer"})),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="CRAC-consolidado-'+d.ano+'.xlsx"',"Cache-Control":"private, no-store"}});
 }
 const doc=new jsPDF({unit:"mm",format:"a4"});let y=31;
 const header=()=>{doc.setFillColor(11,37,69);doc.rect(0,0,210,23,"F");doc.setTextColor(255);doc.setFontSize(16);doc.setFont("helvetica","bold");doc.text("CRAC | RELATÓRIO CONSOLIDADO",12,11);doc.setFontSize(9);doc.setFont("helvetica","normal");doc.text("Temporada "+d.ano+"  ·  Gerado em "+data(d.hoje),12,18);doc.setTextColor(19,40,59);};header();
 for(const s of d.secoes){
  if(y>245){doc.addPage();header();y=31;}
  doc.setFont("helvetica","bold");doc.setFontSize(12);doc.text(s.titulo,12,y);y+=6;doc.setFont("helvetica","normal");doc.setFontSize(9);doc.text(s.referencia,12,y);y+=3;
  autoTable(doc,{startY:y,head:[["Indicador","Valor","Detalhe"]],body:s.indicadores.map(i=>[i.nome,i.valor,i.detalhe??""]),margin:{top:29,bottom:14,left:12,right:12},styles:{fontSize:9,cellPadding:2,overflow:"linebreak"},headStyles:{fillColor:[10,106,157]},columnStyles:{0:{cellWidth:81},1:{cellWidth:48},2:{cellWidth:57}},showHead:"everyPage",willDrawPage:()=>header()});
  y=((doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY)+5;
  for(const n of s.notas??[]){doc.setFontSize(8);const linhas=doc.splitTextToSize(n,186);if(y+linhas.length*4>280){doc.addPage();header();y=31;}doc.text(linhas,12,y);y+=linhas.length*4+2;}y+=7;
 }
 const n=doc.getNumberOfPages();for(let p=1;p<=n;p++){doc.setPage(p);doc.setFontSize(8);doc.setTextColor(100);doc.text("CRAC · Uso interno | "+p+"/"+n,12,289);}
 return new Response(doc.output("arraybuffer"),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="CRAC-consolidado-'+d.ano+'.pdf"',"Cache-Control":"private, no-store"}});
}
