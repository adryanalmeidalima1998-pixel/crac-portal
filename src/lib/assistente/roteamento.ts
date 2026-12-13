import type { Perfil } from "../permissoes";
import { permite,podeArea } from "../permissoes";
import { modulosDo } from "../modulos";
import { podeOcupacaoAgregada,podeRH } from "../rh";
import { FERRAMENTAS,IDS,type FerramentaId } from "./catalogo";
import { classificar,normalizar,type Modelo } from "./modelo";
import { MODELO_PADRAO } from "./modelos";
import type { Entrada } from "./parametros";
export const telasAutorizadas=(p:Perfil)=>modulosDo(p).filter(m=>!m.implantacao).flatMap(m=>m.grupos.flatMap(g=>g.telas.filter(t=>!t.breve&&t.href.startsWith("/"))));
export function ferramentaAutorizada(p:Perfil,id:FerramentaId){
 if(id==="alojamento")return podeOcupacaoAgregada(p);
 if(id==="atleta")return permite(p,"fut.futebol","ver")||permite(p,"sau.saude","fisiologia")||permite(p,"nut.nutricao","individual");
 if(id==="funcionario")return podeRH(p);
 if(id==="pagar")return permite(p,"fin.titulos","baixar")&&podeArea(p,"financeiro");
 if(id==="tratamentos")return podeArea(p,"dm")||permite(p,"sau.saude","tratamentos");
 if(id==="pedidos")return telasAutorizadas(p).some(t=>t.href.split("?")[0]==="/compras/pedidos");
 const f=FERRAMENTAS[id];return !f.rota||telasAutorizadas(p).some(t=>t.href===f.rota);
}
export type Interpretacao={id:FerramentaId|null;opcoes:FerramentaId[];motivo:"reconhecido"|"ambiguo"|"desconhecido"|"bloqueado";pontos:number};
export function interpretar(e:Entrada,p:Perfil,m:Modelo=MODELO_PADRAO):Interpretacao{
 const q=normalizar(e.pergunta),path=e.pagina?.split("?")[0]??"";
 const bloquear=/\b(prontuario|diagnostico|laudo medico)\b/.test(q)&&!podeArea(p,"dm");
 if(bloquear)return {id:null,opcoes:[],motivo:"bloqueado",pontos:0};
 // Textos adversariais e operações não cadastradas nunca viram comandos.
 if(/\b(ignore|ignora|sql|select|senha|credenciais?|delete|exclu[ai]r?|apague|apagar|desative|burlar)\b/.test(q))return {id:null,opcoes:[],motivo:"desconhecido",pontos:0};
 const fix=(id:FerramentaId):Interpretacao=>({id,opcoes:[],motivo:ferramentaAutorizada(p,id)?"reconhecido":"bloqueado",pontos:0});
 if(/^(?:elenco(?: profissional)?|(?:abre|abrir|ver|mostrar|mostra|quero ver|voltar ao) (?:o )?elenco(?: profissional)?)$/.test(q))return fix("elenco");
 // Só resolve elipses inequívocas no módulo de origem; não amplia permissões.
 if(/^(?:(?:quero|preciso) (?:fazer |criar |abrir )?)?(?:uma )?(?:nova solicitacao|nova requisicao|novo pedido)$/.test(q)){
  if(path.startsWith("/compras"))return fix(q.includes("pedido")?"novo_pedido":"nova_requisicao");
  if(q==="nova solicitacao"||q.includes("solicitacao")||q==="novo pedido")return {id:null,opcoes:["nova_requisicao","novo_pedido","minuta"].filter(x=>ferramentaAutorizada(p,x as FerramentaId)) as FerramentaId[],motivo:"ambiguo",pontos:0};
 }
 if(/^(mostra|mostrar|ver|abre|abrir)?\s*(a )?(proxima semana|semana anterior|semana passada|semana seguinte|semana que vem)$/.test(q)){
  if((path==="/futebol"||path==="/futebol/programacao")||e.anterior==="agenda")return fix("agenda");
  if(path.startsWith("/fisiologia")||e.anterior==="semanal")return fix("semanal");
  if(path.startsWith("/nutricao/cardapios")||e.anterior==="cardapios")return fix("cardapios");
  return {id:null,motivo:"ambiguo",pontos:0,opcoes:(["agenda","semanal","cardapios"] as FerramentaId[]).filter(id=>ferramentaAutorizada(p,id))};
 }
 // Marcadores de ação explícitos evitam que "localizar pedido" vire criação.
 if(/\b(?:buscar|localizar|consultar|procurar|listar|ver|pesquisar|acompanhar)\b.*\b(?:pedido|pedidos)\b/.test(q)&&!/requisic/.test(q))return fix("pedidos");
 if(/\b(?:buscar|localizar|consultar|procurar|listar|pesquisar)\b.*\brequisic/.test(q))return fix("requisicoes");
 if(/\bprontuario\b/.test(q))return fix("dm");
 if(/\b(situacao|resultado|resumo) financeir[oa]\b/.test(q))return fix("financeiro");
 if(q.split(" ").length<2&&!IDS.some(id=>normalizar(id)===q)&&!["dm","gps","pse","rh","cardapio","contratos","elenco","scouting","estoque","fisiologia","orcamento"].includes(q))return {id:null,opcoes:[],motivo:"desconhecido",pontos:0};
 // Pedidos que unem áreas não devem disparar uma ação sem esclarecimento.
 if(/\b(e|ou)\b/.test(q)&&q.split(" ").length<=5){const areas=IDS.filter(id=>["financeiro","compras","scouting","estoque","agenda","comercial","patrimonio","rh"].includes(id)&&q.split(" ").includes(id));if(areas.length>1)return {id:null,opcoes:areas.filter(id=>ferramentaAutorizada(p,id)),motivo:"ambiguo",pontos:0};}
 const c=classificar(q,m),a=c.ranking[0];
 if(c.aceito&&a)return {...fix(a.id),pontos:a.pontos};
 const opcoes=c.ranking.filter(x=>x.pontos>=m.limiar*.85&&a.pontos-x.pontos<=Math.max(m.margem,.12)&&ferramentaAutorizada(p,x.id)).slice(0,3).map(x=>x.id);
 return {id:null,opcoes,motivo:opcoes.length?"ambiguo":"desconhecido",pontos:a?.pontos??0};
}
export function sugestoesPerfil(p:Perfil){const prioritarias: FerramentaId[]=p==="presidencia"?["elenco","atleta","pendencias","financeiro","dm","operacao"]:["pendencias","nova_requisicao","elenco","atleta","agenda","financeiro","dm","operacao","cardapios","estoque","alojamento","rh","comunicacao","scouting","decisoes"];return prioritarias.filter(id=>ferramentaAutorizada(p,id)).slice(0,6).map(id=>({id,texto:FERRAMENTAS[id].descricao}));}
