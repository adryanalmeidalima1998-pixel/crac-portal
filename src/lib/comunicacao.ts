import type { Perfil } from "./permissoes";
export const podeComunicacao=(p:Perfil)=>["admin","presidencia","comercial"].includes(p);
export const aprovaComunicacao=(p:Perfil)=>["admin","presidencia","comercial"].includes(p);
export const CANAIS={instagram:"Instagram",facebook:"Facebook",youtube:"YouTube",site:"Site",whatsapp:"WhatsApp",imprensa:"Imprensa",crac_tv:"CRAC TV",outro:"Outro"} as const;
export const STATUS_CONTEUDO={pauta:"Pauta",producao:"Em produção",revisao:"Em revisão",aprovado:"Aprovado",programado:"Programado",publicado:"Publicado",cancelado:"Cancelado"} as const;
export type StatusConteudo=keyof typeof STATUS_CONTEUDO;
export const PROXIMOS:Record<StatusConteudo,StatusConteudo[]>={pauta:["producao","cancelado"],producao:["revisao","cancelado"],revisao:["producao","aprovado","cancelado"],aprovado:["programado","producao","cancelado"],programado:["publicado","producao","cancelado"],publicado:[],cancelado:[]};
