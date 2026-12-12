import Link from "next/link";
import { exigirLogin } from "@/server/auth";
import { sugestoesPerfil } from "@/lib/assistente/roteamento";
import { ChatAssistente } from "@/components/assistente-crac";
import s from "../executivo.module.css";
export const metadata={title:"Inteligência CRAC"};
export default async function Inteligencia(){
 const u=await exigirLogin();
 return <div className={s.page}><header className={s.hero}><div><small>CRAC · Inteligência operacional</small><h1>Assistente CRAC</h1><p>Faça consultas aos dados e navegue pelas rotinas autorizadas.</p></div><div className="toolbar"><Link href="/relatorios/consolidado" className="btn btn-ghost">Relatórios consolidados</Link>{u.perfil==="admin"&&<Link href="/inteligencia/aprendizado" className="btn btn-ghost">Aprendizado</Link>}</div></header><ChatAssistente sugestoes={sugestoesPerfil(u.perfil)}/><p className="small muted">Modelo supervisionado interno. Sem API externa de IA. O assistente não executa pagamentos, aprovações ou alterações automaticamente. Perguntas e respostas não são armazenadas no histórico de aprendizado.</p></div>;
}
