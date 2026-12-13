import "server-only";
import { addDias, segundaDe } from "@/lib/futebol/microciclo";
import { CATEGORIAS, horarioExibido } from "@/lib/futebol/programacao-semanal";
import { hojeBR } from "@/lib/periodo";
import type { Usuario } from "./auth";
import { programacaoSemanal } from "./futebol/programacao-semanal";

export async function agendaDoInicio(u: Usuario) {
 const hoje=hojeBR().iso,inicio=segundaDe(hoje),ate=addDias(hoje,7);
 const semanas=await Promise.all([programacaoSemanal(u,inicio),programacaoSemanal(u,addDias(inicio,7))]);
 if(!semanas[0])return null;
 return semanas.flatMap(s=>s?.dias??[]).filter(d=>d.data>=hoje&&d.data<=ate).flatMap(d=>d.itens)
 .filter(i=>i.origem==="manual"||i.status==="planejada"||i.status==="agendado")
 .slice(0,3).map(i=>({titulo:i.titulo,tipo:CATEGORIAS[i.tipo].label,href:`/futebol/programacao?inicio=${segundaDe(i.data)}#atividade-${i.id}`,data:i.data,hora:horarioExibido(i)||null,local:i.local}));
}
