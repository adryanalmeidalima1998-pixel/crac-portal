import {exigirLogin} from "@/server/auth";
import {notFound,redirect} from "next/navigation";
export default async function Store(){
 const u=await exigirLogin();if(!["comercial","financeiro","presidencia"].includes(u.perfil))notFound();
 redirect("/processos?tipo=loja");
}
