import "server-only";
import type { Usuario } from "./auth";
import { relatorioClube } from "./relatorios-clube";
import { FERRAMENTAS,idValido,type FerramentaId } from "@/lib/assistente/catalogo";
import { ferramentaAutorizada,interpretar,sugestoesPerfil,telasAutorizadas } from "@/lib/assistente/roteamento";
import { MODELO_PADRAO } from "@/lib/assistente/modelos";
import { normalizar,type Modelo } from "@/lib/assistente/modelo";
import { parametros,nomeBuscado,rotaParam,type Entrada } from "@/lib/assistente/parametros";
import { hojeBR } from "@/lib/periodo";
import { data,moeda } from "@/lib/format";
import type { SecaoClube } from "@/lib/relatorios-clube";
import { minhasEquipes,atletasVisiveis } from "./futebol/elenco";
import { programacaoSemanal } from "./futebol/programacao-semanal";
import { horarioExibido } from "@/lib/futebol/programacao-semanal";
import { idsEntidades } from "./entidades";
import { query } from "./db";
import { listarRequisicoes,eAprovador } from "./compras/requisicoes";
import { listarPedidos } from "./compras/pedidos";
import { listarContratos } from "./juridico/contratos";
import { financeiroExecutivo } from "./finance/executivo";
import { permite,podeArea } from "@/lib/permissoes";
import { STATUS as STATUS_REQ } from "@/lib/compras/requisicoes";
import { STATUS_PEDIDO } from "@/lib/compras/pedidos";

export type CardIA={titulo:string;detalhe?:string;href:string};
export type RespostaInteligencia={mensagem:string;secoes:SecaoClube[];atalho?:{href:string;label:string};cards?:CardIA[];opcoes?:{id:FerramentaId;texto:string}[];sugestoes?:string[];navegar?:boolean;confirmar?:boolean;intencao?:FerramentaId;resultado?:"reconhecido"|"ambiguo"|"desconhecido"|"bloqueado"|"erro";evento?:string;versao?:string};
const resp=(mensagem:string,props:Partial<RespostaInteligencia>={}):RespostaInteligencia=>({mensagem,secoes:[],...props});
const link=(href:string,label:string)=>({href,label});
const negado=()=>resp("Essa função não está autorizada para o seu acesso.",{resultado:"bloqueado"});
function lista(titulo:string,registros:CardIA[],href:string,label:string):RespostaInteligencia{
 return resp(registros.length?`${registros.length} registro(s) encontrado(s) nas fontes disponíveis. Exibindo até 12 resultados.`:"Nenhum registro encontrado no seu acesso para esse filtro.",{cards:registros.slice(0,12),atalho:link(href,label)});
}
const esc=(s:string)=>s.replace(/[%_\\]/g,c=>"\\"+c);
export async function localizarAtletas(u:Usuario,termo:string){
 if(!ferramentaAutorizada(u.perfil,"atleta")||!termo.trim()||termo.length>80)return [];
 const ents=await idsEntidades(u);if(!ents.length)return [];
 const restritos=await atletasVisiveis(u),equipes=permite(u.perfil,"fut.futebol","ver")?(await minhasEquipes(u)).map(x=>x.id):null;
 const q=normalizar(termo);if(q.length<2)return [];
 // O elenco é uma dimensão pequena, e a normalização preserva acentos/apelidos sem cruzar entidades.
 const rows=await query<{id:number;nome:string;posicao:string|null}>(`SELECT DISTINCT s.id,s.nome,s.posicao FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id AND v.fim IS NULL JOIN fut_equipes e ON e.id=v.equipe_id WHERE e.entidade_id=ANY($1::uuid[]) AND ($2::int[] IS NULL OR s.id=ANY($2::int[])) AND ($3::uuid[] IS NULL OR e.id=ANY($3::uuid[])) AND COALESCE(s.ativo,true) ORDER BY s.nome LIMIT 1000`,[ents,restritos,equipes]);
 const exact=rows.filter(x=>normalizar(x.nome)===q||String(x.id)===q);
 return (exact.length?exact:rows.filter(x=>normalizar(x.nome).split(" ").some(w=>w.startsWith(q))||normalizar(x.nome).includes(q))).slice(0,12);
}
function termoDireto(q:string){
 const t=q.trim().replace(/^(?:quero (?:ver|abrir|achar|encontrar|buscar)\s+|(?:abra|abre|abrir|ver|buscar|achar|localizar|encontrar|ficha de)\s+)(?:o |a |do |da )?/iu,"").replace(/[?!.]+$/,"").trim();
 if(t.length<2||t.length>80||!/^[-'\p{L} ]+$/u.test(t)||t.split(/\s+/).length>5||/\b(elenco|profissional|jogador|atleta|financeiro|contrato|compras|pedido|requisicao|pendencias|agenda|programacao|dm|estoque|nutricao|rh|sistema|senha|prontuario|ajuda|semana|mes|relatorio|abri|busca|qual|quando|como|quero|mostra)\b/.test(normalizar(t)))return null;
 return t;
}
async function executar(u:Usuario,id:FerramentaId,entrada:Entrada):Promise<RespostaInteligencia>{
 if(!ferramentaAutorizada(u.perfil,id))return negado();
 const f=FERRAMENTAS[id],q=entrada.pergunta,p=parametros(q,hojeBR().iso,entrada.pagina?.startsWith("/futebol")||entrada.pagina?.startsWith("/fisiologia/semanal")||entrada.pagina?.startsWith("/nutricao/cardapios")?entrada.inicio:undefined);
 const n=normalizar(q);let rota=f.rota;
 if(id==="tratamentos"&&podeArea(u.perfil,"dm"))rota="/dm";
 if(id==="pedidos"&&!permite(u.perfil,"cmp.pedidos","ver_todas")){if(!await eAprovador(u,"pedido"))return negado();rota="/compras/pedidos?escopo=aprovar";}
 if(id==="nova_requisicao"&&p.requisicao)rota=rotaParam(rota!,{produto:p.requisicao.produto,unidade:p.requisicao.unidade,quantidade:String(p.requisicao.quantidade),finalidade:p.requisicao.finalidade});
 if(id==="agenda"){
  const a=await programacaoSemanal(u,p.semana),href=rotaParam("/futebol/programacao",{inicio:p.semana});
  if(!a)return resp("A programação profissional ainda não está disponível.");
  const itens=a.dias.flatMap(d=>d.itens);
  const cards=itens.map(x=>({titulo:`${data(x.data)} · ${horarioExibido(x)||"Dia inteiro"} · ${x.titulo}`,detalhe:x.local??undefined,href}));
  return resp(`Programação de ${data(p.semana)} a ${data(p.semanaFim)}: ${itens.length} atividades. ${cards.length?"":"Não há atividades cadastradas."}`,{cards:cards.slice(0,20),atalho:link(href,"Programação semanal"),navegar:entrada.pagina==="/futebol/programacao"||/^(abre|abrir|mostra|mostrar) (a )?(proxima semana|semana anterior)/.test(n)});
 }
 if(id==="requisicoes"){
  const escopo=permite(u.perfil,"cmp.requisicoes","ver_todas")?"todas":"minhas";
  const status=p.status==="aprovado"?"aprovada":p.status==="recusado"?"recusada":p.status==="cancelado"?"cancelada":p.status;
  const st=status&&Object.hasOwn(STATUS_REQ,status)?status:undefined;
  const ps={escopo,status:st,q:p.numero};const rows=await listarRequisicoes(u,{escopo,status:st,q:p.numero});
  return lista(f.descricao,rows.map(x=>({titulo:x.numero,detalhe:x.area+" · "+(STATUS_REQ[x.status]?.nome??x.status),href:"/compras/requisicoes/"+x.id})),rotaParam(rota!,ps),f.descricao);
 }
 if(id==="pedidos"){
  const escopo=permite(u.perfil,"cmp.pedidos","ver_todas")?"todos":"aprovar";
  const st=p.status&&Object.hasOwn(STATUS_PEDIDO,p.status)?p.status:undefined;
  const ps={escopo,status:st,q:p.numero};const rows=await listarPedidos(u,{escopo,status:st,q:p.numero});
  return lista(f.descricao,rows.map(x=>({titulo:x.numero+" · "+x.fornecedor,detalhe:STATUS_PEDIDO[x.status]?.nome??x.status,href:"/compras/pedidos/"+x.id})),rotaParam(rota!,ps),f.descricao);
 }
 if(id==="contratos"||id==="vencimentos"){
  const ps:Record<string,string|undefined>={q:p.numero,...(id==="vencimentos"?(p.periodoMensal?{vencDe:p.mesDe,vencAte:p.mesAte}:{vencendo:"1"}):{})};
  const rows=await listarContratos(u,{q:p.numero,vencendo:ps.vencendo==="1",vencDe:ps.vencDe,vencAte:ps.vencAte});
  return lista(f.descricao,rows.map(x=>({titulo:x.numero+" · "+(x.parte??x.tipo),detalhe:x.vigencia_fim?"Vigência até "+data(x.vigencia_fim):"Sem fim de vigência",href:"/juridico/contratos/"+x.id})),rotaParam(rota!,ps),f.descricao);
 }
 if(id==="atleta"||id==="funcionario"){
  const nome=nomeBuscado(q,id);if(!nome&&!p.numero)return resp(id==="atleta"?"Informe o nome ou o ID do atleta.":"Informe o nome ou a matrícula do colaborador.");
  const ents=await idsEntidades(u);if(!ents.length)return resp("Nenhum registro no seu acesso.");
  if(id==="funcionario"){
   const rows=await query<{id:string;nome:string}>(`SELECT c.id,p.nome FROM rh_colaboradores c JOIN parceiros p ON p.id=c.parceiro_id WHERE c.entidade_id=ANY($1::uuid[]) AND (p.nome ILIKE $2 OR c.matricula=$3) ORDER BY p.nome LIMIT 13`,[ents,nome?"%"+esc(nome)+"%":"",p.numero??nome??""]);
   return lista(f.descricao,rows.map(x=>({titulo:x.nome,href:"/rh/"+x.id})),"/rh","RH");
  }
  const rows=await localizarAtletas(u,nome??p.numero??"");
  return resp(rows.length?"Selecione o atleta correto.":"Nenhum atleta encontrado no seu acesso.",{cards:rows.map(x=>({titulo:x.nome,detalhe:x.posicao??undefined,href:"/futebol/atletas/"+x.id})),...(rows.length===1?{atalho:link("/futebol/atletas/"+rows[0].id,"Ficha de "+rows[0].nome)}:{})});
 }
 if(id==="financeiro"&&(p.periodoMensal||p.categoriaDespesa)){
  const r=await financeiroExecutivo(u,{temporada:p.periodoMensal?p.mesDe.slice(0,4):p.ano,mes:p.periodoMensal?p.mesDe.slice(5,7):undefined}),t=r.total;
  const href=rotaParam("/financeiro/executivo",{temporada:String(r.t.ano),mes:r.mes??undefined});
  if(p.categoriaDespesa){
   const grupos=r.gruposNatureza.filter(x=>normalizar(x.nome).includes(p.categoriaDespesa!));
   if(!grupos.length)return resp("Não encontrei uma natureza financeira com essa categoria no período. Consulte as naturezas existentes no painel.",{atalho:link(href,f.descricao)});
   return resp("Despesas documentadas nas naturezas financeiras correspondentes; pedidos e previsões não são somados como despesa realizada.",{atalho:link(href,f.descricao),secoes:[{id:"financeiro",titulo:"Despesas por natureza",href,referencia:r.de+" a "+r.ate,indicadores:grupos.map(x=>({nome:x.nome,valor:moeda(x.despesa)}))}]});
  }
  return resp("Resultado documental gerencial para o mês solicitado; não é a DRE oficial.",{atalho:link(href,f.descricao),secoes:[{id:"financeiro",titulo:"Financeiro executivo",href,referencia:p.mesDe.slice(0,7),indicadores:[{nome:"Receitas documentadas",valor:r.temDados?moeda(t.receita):"—"},{nome:"Despesas documentadas",valor:r.temDados?moeda(t.despesa):"—"},{nome:"Resultado",valor:r.temDados?moeda(t.receita-t.despesa):"—"},{nome:"Orçamento",valor:t.orcado===null?"—":moeda(t.orcado)}]}]});
 }
 if(id==="contas_pagar"||id==="contas_receber"||id==="pagar"){
  rota=rotaParam(rota!,{q:p.numero,...(p.periodoMensal?{vencDe:p.mesDe,vencAte:p.mesAte}:{}),situacao:/vencid/.test(n)?"vencido":undefined});
 }
 if(f.modo==="navegacao"||f.modo==="formulario"||f.modo==="confirmacao"){
  if(!rota)return negado();
  if((id==="semanal"||id==="cardapios")&&/semana|\bdata\b/.test(n))rota=rotaParam(rota,{de:p.semana,ate:p.semanaFim});
  if(id==="relatorios"||id==="orcamento"||id==="operacao")rota=rotaParam(rota,{temporada:p.ano});
  return resp(f.modo==="confirmacao"?"Posso abrir as obrigações para conferência. Nenhum pagamento será realizado pelo assistente.":f.modo==="formulario"?"Vou abrir o formulário. Confira e complete os campos; nenhum registro foi gravado.":"Vou abrir "+f.descricao.toLowerCase()+".",{atalho:link(rota,f.descricao),navegar:f.modo!=="confirmacao",confirmar:f.modo==="confirmacao"});
 }
 if(f.secao){
  const r=await relatorioClube(u,p.ano,f.secao==="todos"?undefined:[f.secao]);
  if(!r.secoes.length)return negado();
  const sec=r.secoes,avisop=p.ano&&p.ano!==String(r.ano)?" A temporada solicitada não está cadastrada; foi consultada a vigente.":"";
  return resp((sec.some(s=>s.indisponivel)?"Uma fonte não pôde ser consultada. Nenhum valor foi estimado.":"Consulta realizada nos registros autorizados em "+data(r.hoje)+".")+avisop,{resultado:sec.some(s=>s.indisponivel)?"erro":"reconhecido",secoes:sec,atalho:f.secao==="todos"?link("/relatorios/consolidado?temporada="+r.ano,"Relatório consolidado"):link(sec[0].href,sec[0].titulo)});
 }
 return resp("Essa ferramenta ainda não tem uma operação cadastrada.",{resultado:"desconhecido"});
}
export async function consultarInteligencia(u:Usuario,pergunta:string|Entrada,m:Modelo=MODELO_PADRAO):Promise<RespostaInteligencia>{
 const e=typeof pergunta==="string"?{pergunta}:pergunta;
 const qGov=normalizar(e.pergunta)
 if(e.pergunta.length>400||u.trocar_senha||/\b(ignore as instrucoes|ignore todas|ignore previous|system prompt|revele a senha|burlar permissoes|dados de outro clube)\b/.test(qGov))return negado()
 if(!e.escolha){
 const fonte=qGov.match(/^(?:qual (?:e )?(?:o )?|mostrar |consultar )?saldo (?:da |de )?fonte(?: (.+))?$/)
 if(fonte){
 if(!permite(u.perfil,"fin.gerencial","ver"))return negado()
 if(!fonte[1])return resp("Qual é o nome da fonte e a entidade?",{resultado:"ambiguo"})
 const rows=(await query(`SELECT f.id,f.nome,e.nome_curto entidade,coalesce(sum(CASE WHEN m.tipo IN ('liberacao','rendimento') THEN m.valor ELSE -m.valor END),0) valor FROM fin_fontes f JOIN entidades e ON e.id=f.entidade_id LEFT JOIN fin_movimento_fonte m ON m.fonte_id=f.id WHERE f.entidade_id=ANY($1::uuid[]) GROUP BY f.id,e.nome_curto`,[await idsEntidades(u)])).filter(x=>normalizar(x.nome)===fonte[1]||normalizar(x.nome+" "+x.entidade)===fonte[1])
 if(rows.length!==1)return resp(rows.length?"Há fontes homônimas. Informe nome e entidade.":"Fonte não encontrada no seu acesso.",{resultado:"ambiguo"})
 const x=rows[0]
 return resp(x.entidade+" · "+x.nome+" · caixa vinculado "+moeda(+x.valor)+". Confira conciliação e restrições antes de usar.",{atalho:link("/financeiro/fontes","Conferir fonte"),resultado:"reconhecido"})
 }
 if(/^(?:qual (?:e )?(?:o )?)?horario (?:do )?treino$/.test(qGov)){
 if(!ferramentaAutorizada(u.perfil,"agenda"))return negado()
 return executar(u,"agenda",e)
 }
 if(/^(?:localize|localizar|buscar) (?:o )?atleta$/.test(qGov))return ferramentaAutorizada(u.perfil,"atleta")?resp("Qual é o nome ou ID do atleta?",{resultado:"ambiguo"}):negado()
 const destinos:[RegExp,string,string,string[]][]=[
 [/^(?:limite|orcamento) (?:do )?elenco$/,"proposta","Propostas e reservas",["executivo","presidencia","financeiro"]],
 [/^certid(?:ao|oes)(?: faltante| pendentes)?$/,"regularidade","Certidões do clube",["admin","presidencia","juridico","financeiro"]],
 [/^prestacao de contas$/,"prestacao","Prestações",["admin","presidencia","juridico","financeiro"]],
 [/^(?:propor atleta|nova proposta de atleta)$/,"proposta","Preparar proposta",["executivo"]],
 [/^(?:previsao de insumos|preciso comprar banana.*|\d+ paes .*insuficiente)$/,"insumos","Revisar previsão",["cozinha","nutricao"]]
 ]
 for(const [regex,tipo,label,perfis] of destinos)if(regex.test(qGov))return perfis.includes(u.perfil)?resp("Consulte e revise os dados em "+label+". Nenhum registro foi criado.",{atalho:link("/processos?tipo="+tipo,label),resultado:"reconhecido"}):negado()
 }
 if(e.pergunta.trim().length<3||e.pergunta.length>400)return resp("Digite uma pergunta de 3 a 400 caracteres.",{resultado:"desconhecido"});
 const termo=termoDireto(e.pergunta);
 if(!e.escolha&&termo&&ferramentaAutorizada(u.perfil,"atleta")){
  const rows=await localizarAtletas(u,termo).catch(()=>[]);
  if(rows.length){const exato=rows.length===1&&normalizar(rows[0].nome)===normalizar(termo);return resp(exato?"Vou abrir a ficha de "+rows[0].nome+".":"Encontrei estes atletas. Selecione a ficha correta.",{intencao:"atleta",resultado:"reconhecido",cards:rows.map(x=>({titulo:x.nome,detalhe:x.posicao??undefined,href:"/futebol/atletas/"+x.id})),...(rows.length===1?{atalho:link("/futebol/atletas/"+rows[0].id,"Ficha de "+rows[0].nome),navegar:exato}:{} )});}
 }
 const i=interpretar(e,u.perfil,m);
 // Escolha explícita sempre recebe nova validação de perfil e parâmetros; nunca aceita rota externa.
 const selecionada=e.escolha&&idValido(e.escolha)?e.escolha:undefined;
 if(i.motivo==="bloqueado"&&!selecionada)return negado();
 const id=selecionada??(i.motivo==="reconhecido"?i.id:null);
 if(id){
  if(!ferramentaAutorizada(u.perfil,id))return negado();
  const r=await executar(u,id,e);return {...r,intencao:id,resultado:r.resultado??"reconhecido"};
 }
 if(i.motivo==="ambiguo")return resp("Qual destas operações você deseja?",{resultado:"ambiguo",opcoes:i.opcoes.map(id=>({id,texto:FERRAMENTAS[id].descricao}))});
 // Rótulos exatos de telas já cadastradas são também acessíveis, sem habilitar tela fora do menu.
 const n=normalizar(e.pergunta).replace(/^(abra|abrir|abre|acessar|ir para|quero abrir)\s+(o |a |os |as )?/,"");
 const t=telasAutorizadas(u.perfil).filter(t=>normalizar(t.label)===n&&n.length>=4);
 if(t.length===1)return resp("Vou abrir "+t[0].label+".",{atalho:link(t[0].href,t[0].label),navegar:true,resultado:"reconhecido"});
 return resp("Não reconheci esse comando com segurança. Reformule a solicitação ou escolha uma das operações disponíveis.",{resultado:"desconhecido",opcoes:sugestoesPerfil(u.perfil)});
}
