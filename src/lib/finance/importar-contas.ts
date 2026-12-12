import { normalizarDocumento,formatoCNPJ } from "@/lib/documentos-fiscais";
export type ContaImportada={grupo:"CRAC"|"CRAC SAF"|"CRAC Store";nome:string;nome_empresarial:string;cnpj:string|null;endereco:string;banco:string;agencia:string;agencia_digito:string;operacao:string;numero_conta:string;conta_digito:string;incompleta:boolean};
/** Formato institucional enviado pelo clube. Não procura correspondências aproximadas. */
export function lerDadosBancarios(linhas:string[]):ContaImportada[]{
 const grupos:Record<string,ContaImportada["grupo"]>={"CRAC ASSOCIAÇÃO":"CRAC","CRAC SAF":"CRAC SAF","CRAC STORE":"CRAC Store"};
 const out:ContaImportada[]=[];let g:ContaImportada|null=null;
 const separar=(v:string)=>{const m=v.trim().match(/^([0-9.]+)(?:-([0-9A-Z]))?$/i);return m?[m[1].replace(/\./g,""),m[2]??""]:["",""]};
 for(const line of linhas){const s=line.trim();if(!s)continue;const grupo=grupos[s.toUpperCase()];
  if(grupo){g={grupo,nome:grupo+" - conta",nome_empresarial:"",cnpj:null,endereco:"",banco:"",agencia:"",agencia_digito:"",operacao:"",numero_conta:"",conta_digito:"",incompleta:true};out.push(g);continue;}
  if(!g)continue;
  const campo=s.match(/^([^:]+):\s*(.*)$/);if(campo){const k=campo[1].trim().toUpperCase(),v=campo[2].trim();
   if(k==="CNPJ"){const d=normalizarDocumento(v);g.cnpj=formatoCNPJ(d)?d:null;}
   else if(k==="BANCO")g.banco=v;
   else if(k==="AGÊNCIA"||k==="AGENCIA")[g.agencia,g.agencia_digito]=separar(v);
   else if(k==="OPERAÇÃO"||k==="OPERACAO")g.operacao=v;
   else if(k==="CONTA CORRENTE")[g.numero_conta,g.conta_digito]=separar(v);
   continue;
  }
  if(!g.nome_empresarial)g.nome_empresarial=s;else g.endereco+=(g.endereco?" · ":"")+s;
 }
 return out.map(x=>({...x,incompleta:!(x.cnpj&&x.banco&&x.agencia&&x.numero_conta)}));
}
