import { z } from "zod";

export const setores = ["fisioterapia","nutricao","cozinha","fisiologia","comissao","saude","executivo",
  "administrativo","almoxarifado","compras","comercial","supervisor","auxiliar"] as const;
export function telefoneBR(valor:string) {
  if (!/^[+() .0-9-]+$/.test(valor)) return "";
  const numeros=valor.replace(/\D/g,"");
  const local=numeros.length===13 && numeros.startsWith("55") ? numeros.slice(2) : numeros;
  return /^[1-9]\d9\d{8}$/.test(local) ? "55"+local : "";
}
export const convite = z.strictObject({
  nome:z.string().trim().min(3).max(100).regex(/^[\p{L}\p{M} .’'-]+$/u),
  telefone:z.string().max(32).transform(telefoneBR).refine(Boolean),
  email:z.string().trim().toLowerCase().max(160).email().endsWith("@cracoficial.com.br"),
  perfil:z.enum(setores), entidade:z.uuid()
});
export const loteConvites=z.array(convite).min(1).max(30).refine(xs=>
  (["email","telefone","nome"] as const).every(k=>new Set(xs.map(x=>x[k].toLowerCase())).size===xs.length));
export function sugerirLogin(nome:string) {
  const partes=nome.trim().toLowerCase().normalize("NFD").replace(/[^a-z ]/g,"").split(/ +/);
  return partes.length<2 ? "" : partes[0]+"."+partes.at(-1)+"@cracoficial.com.br";
}
export function cartoes(contatos:{nome:string;telefone:string}[]) {
  return contatos.map(x=>{
    const tel=telefoneBR(x.telefone);
    if(!tel || !x.nome.trim() || /[\r\n]/.test(x.nome)) throw Error("Confira a lista.");
    const nome=x.nome.trim().replace(/[\\,;]/g,"\\$&");
    return ["BEGIN:VCARD","VERSION:3.0","N:;"+nome+";;;","FN:"+nome,"ORG:CRAC","TEL;TYPE=CELL:+"+tel,"END:VCARD",""].join("\r\n");
  }).join("");
}
