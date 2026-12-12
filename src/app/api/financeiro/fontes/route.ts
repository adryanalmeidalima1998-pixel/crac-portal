import { usuarioAtual } from "@/server/auth";
import { podeGerencial } from "@/server/finance/gerencial";
import { painelFontes } from "@/server/finance/fontes";
const cell=(v:unknown)=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
const br=(x:number|null)=>x===null?"":(x/100).toFixed(2).replace(".",",");
export async function GET(){
 const u=await usuarioAtual();if(!u||u.trocar_senha||!podeGerencial(u,"ver"))return new Response("Sem acesso",{status:403});
 const d=await painelFontes(u);
 const rows=[["Entidade","Fonte","Instrumento","Rubrica","Orçamento atualizado","Reservado","Comprometido","Realizado","Liberação fonte","Rendimentos fonte","Restituições fonte","Saldo fonte","Saldo extrato importado"],
 ...d.fontes.flatMap(f=>[[f.entidade,f.nome,f.numero??"","TOTAL FONTE","","",br(f.comprometido),br(f.realizado),br(f.liberado),br(f.rendimentos),br(f.restituicoes),br(f.saldo),br(f.saldoExtrato)],...d.rubricas.filter(r=>r.fonte_id===f.id).map(r=>[f.entidade,f.nome,f.numero??"",r.nome,Number(r.atualizado).toFixed(2).replace(".",","),br(r.reservado),br(r.comprometido),br(r.realizado),"","","","",""])])];
 return new Response("\uFEFF"+rows.map(r=>r.map(cell).join(";")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="fontes-crac.csv"',"Cache-Control":"private, no-store"}});
}
