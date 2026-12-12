export type IndicadorClube={nome:string;valor:string;detalhe?:string};
export type SecaoClube={id:string;titulo:string;referencia:string;href:string;indicadores:IndicadorClube[];notas?:string[];indisponivel?:boolean};
export type RelatorioClube={ano:number;atual:number;hoje:string;temporadas:{ano:number;nome:string}[];secoes:SecaoClube[]};
export const sigla=(n:number)=>n.toLocaleString("pt-BR");
