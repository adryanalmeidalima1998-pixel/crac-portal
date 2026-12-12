import type { Perfil } from "./permissoes";
export const podeRH=(p:Perfil)=>["admin","presidencia","administrativo"].includes(p);
export const podeOcupacaoAgregada=(p:Perfil)=>podeRH(p)||p==="cozinha"||p==="nutricao";
export const TIPOS_VINCULO={clt:"CLT",pj:"Pessoa jurídica",estagio:"Estágio",autonomo:"Autônomo",outro:"Outro"} as const;
export type Intervalo={inicio:string;fim:string|null};
export const sobrepoe=(a:Intervalo,b:Intervalo)=>a.inicio<(b.fim??"9999-12-31")&&b.inicio<(a.fim??"9999-12-31");
/** Pico simultâneo, não quantidade total de reservas durante o intervalo. Saídas precedem entradas no mesmo dia. */
export function picoOcupacao(intervalos:Intervalo[]){
 const eventos=intervalos.flatMap(x=>[{data:x.inicio,delta:1},...(x.fim?[{data:x.fim,delta:-1}]:[])])
  .sort((a,b)=>a.data.localeCompare(b.data)||a.delta-b.delta);
 let n=0,pico=0;for(const e of eventos){n+=e.delta;pico=Math.max(pico,n);}return pico;
}
export function dataValida(s:string){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+"T12:00:00Z"))&&new Date(s+"T12:00:00Z").toISOString().slice(0,10)===s;}
