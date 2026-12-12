/** CNPJ numérico / alfanumérico (12 caracteres + dois DVs numéricos). Não descartar letras. */
export function normalizarDocumento(texto:string|null|undefined){return (texto??"").trim().toUpperCase().replace(/[.\-/\s]/g,"");}
export function dvCNPJ(base:string){
 const calcular=(s:string,pesos:number[])=>{const r=[...s].reduce((a,c,i)=>a+(c.charCodeAt(0)-48)*pesos[i],0)%11;return r<2?"0":String(11-r)};
 const primeiro=calcular(base,[5,4,3,2,9,8,7,6,5,4,3,2]);return primeiro+calcular(base+primeiro,[6,5,4,3,2,9,8,7,6,5,4,3,2]);
}
export function formatoCNPJ(v:string){return /^[A-Z0-9]{12}[0-9]{2}$/.test(v);}
export function cnpjValido(v:string){const s=normalizarDocumento(v);return formatoCNPJ(s)&&!/^([0-9])\1{13}$/.test(s)&&dvCNPJ(s.slice(0,12))===s.slice(12)}
export function formatoCPF(v:string){return /^\d{11}$/.test(v)}
