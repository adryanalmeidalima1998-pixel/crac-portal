import { usuarioAtual } from "@/server/auth";
import { podeGerencial } from "@/server/finance/gerencial";
import { financeiroExecutivo } from "@/server/finance/executivo";
import { ESTAGIOS } from "@/lib/finance/gerencial";
const cell=(x:unknown)=>{let s=String(x??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
export async function GET(req:Request){
 const u=await usuarioAtual();if(!u||u.trocar_senha||!podeGerencial(u,"ver"))return new Response("Sem acesso",{status:403});
 const d=await financeiroExecutivo(u,Object.fromEntries(new URL(req.url).searchParams));
 const centros=new Map(d.centrosDisponiveis.map(c=>[c.id,c.nome]));
 const linhas=[["Documento","Descrição","Tipo","Estágio","Competência","Data de caixa / vencimento","Centro de custo","Valor (R$)"],...d.origens.map(m=>[m.origem_numero,m.descricao,m.tipo,ESTAGIOS[m.estagio],m.competencia,m.data_fluxo,centros.get(m.centro_custo_id??"")??"Sem centro",m.valor.toFixed(2).replace(".",",")])];
 return new Response("\uFEFF"+linhas.map(r=>r.map(cell).join(";")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="financeiro-executivo-${d.t.ano}.csv"`,"Cache-Control":"no-store"}});
}
