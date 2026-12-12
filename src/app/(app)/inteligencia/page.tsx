import Link from "next/link";
import { exigirLogin } from "@/server/auth";
import { permite } from "@/lib/permissoes";
import { podeRH,podeOcupacaoAgregada } from "@/lib/rh";
import { podeCentral } from "@/lib/central-decisoes";
import { podeOperacao } from "@/lib/operacao-jogos";
import { podeComunicacao } from "@/lib/comunicacao";
import { Assistente } from "./assistente";
import s from "../executivo.module.css";
export const metadata={title:"Inteligência CRAC"};
export default async function Inteligencia(){
 const u=await exigirLogin(),p=u.perfil;
 const qs=["Quais são minhas pendências?","Resumo do clube",...(permite(p,"fin.gerencial","ver")?["Qual o resultado financeiro de 2027?"]:[]),...(permite(p,"fut.futebol","ver")?["Programação da semana","Qual a disponibilidade do elenco?"]:[]),...(permite(p,"fut.futebol","ver_montagem")?["Quanto custa o elenco planejado?"]:[]),...(podeCentral(p)?["Aprovações pendentes"]:[]),...(podeOperacao(p)?["Operação de partidas"]:[]),...(podeRH(p)?["Documentos vencidos do RH"]:[]),...(podeOcupacaoAgregada(p)?["Qual a lotação do alojamento?"]:[]),...(podeComunicacao(p)?["Situação do calendário editorial"]:[])];
 return <div className={s.page}><header className={s.hero}><div><small>CRAC · Inteligência operacional</small><h1>Assistente CRAC</h1><p>Entenda os dados e encontre as rotinas do clube usando linguagem natural.</p></div><Link href="/relatorios/consolidado" className="btn btn-ghost">Relatórios consolidados</Link></header>
 <Assistente sugestoes={qs}/><p className="small muted">Motor interno de interpretação de comandos e consultas autorizadas, sem API de IA externa. Não é um modelo de linguagem generativo e não executa aprovações, pagamentos ou alterações.</p></div>;
}
