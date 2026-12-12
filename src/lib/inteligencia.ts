export const normalizar=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ").trim();
const INTENCOES:[string,string[]][]=[
 ["montagem",["custo do elenco","valor do elenco","folha do elenco","custo por posicao","montagem","elenco custa","quanto custa","salarios por posicao"]],
 ["fisiologia",["fisiologia","gps","catapult","bem estar","pse","carga de treino","respostas pre atividade"]],
 ["scouting",["scouting","pareceres","monitoramento de mercado","base de atletas","mercado de atletas"]],
 ["agenda",["programacao da semana","agenda","treinos","microciclo","proximo jogo","amistoso","programacao","calendario de jogos"]],
 ["futebol",["indisponivel","indisponiveis","disponibilidade","atletas lesionados","departamento medico","jogadores disponiveis","elenco","atletas"]],
 ["decisoes",["aprovar","aprovacoes","central de decisoes","requisicoes para aprovar"]],
 ["financeiro",["financeiro","caixa","orcamento","receita","despesa","contas a pagar","contas a receber","folha salarial","resultado","financeira","dre","saldo"]],
 ["operacao",["checklist","operacao da partida","operacao de partidas","logistica","tarefas do jogo","bloqueio do jogo","operacional"]],
 ["compras",["pedido de compra","requisicao de compra","cotacoes","compras","fornecedores"]],
 ["estoque",["estoque","almoxarifado","inventario","reposicao","abaixo do minimo"]],
 ["juridico",["contrato","contratos","minuta","juridico"]],
 ["comunicacao",["comunicacao","calendario editorial","pauta","publicacao","imprensa","crac tv","conteudos"]],
 ["comercial",["patrocinio","patrocinadores","comercial","contrapartida","propriedades comerciais","negociacao"]],
 ["patrimonio",["patrimonio","propriedades","imoveis","manutencao","locacoes"]],
 ["alojamento",["alojamento","quartos","ocupacao","lotacao","vagas no alojamento","moradores","moradia"]],
 ["rh",["rh","colaboradores","funcionarios","documentos vencidos","escalas de trabalho","recursos humanos"]],
 ["nutricao",["nutricao","cozinha","cardapio","refeitorio","refeicoes"]],
 ["alertas",["pendencias","alertas","prioridades","o que precisa","o que falta","atencao","urgente"]],
 ["todos",["relatorio","resumo","situacao do clube","visao geral","indicadores","painel do clube","como esta o clube"]]
];
export type Intencao={secao:string|null;ano:string|undefined;abrir:boolean};
export function interpretarPergunta(pergunta:string):Intencao{
 const q=normalizar(pergunta);const tokens=new Set(q.split(" "));
 const ano=q.match(/\b20\d{2}\b/)?.[0];let melhor:{id:string;pontos:number}|null=null;
 for(const [id,termos] of INTENCOES){
  let pontos=0;for(const t of termos){const w=t.split(" ");if(w.length===1?tokens.has(t)||[...tokens].some(x=>x===t+"s"||x===t+"es"):(" "+q+" ").includes(" "+t+" "))pontos=Math.max(pontos, w.length*4+t.length/100);}
  if(pontos>0&&(!melhor||pontos>melhor.pontos))melhor={id,pontos};
 }
 return {secao:melhor?.id??null,ano,abrir:/^(abrir|abra|ir para|acessar|acesso|mostrar pagina|quero abrir|quero gerar|gerar|novo|nova)\b/.test(q)};
}
type TelaIA={href:string;label:string};
const ROTAS:[string,string[]][]=[
 ["/compras/requisicoes/nova",["nova requisicao","requisicao de compra","requisicao"]],
 ["/compras/pedidos/novo",["novo pedido","pedido de compra"]],
 ["/juridico/minutas/nova",["minuta de contrato","gerar minuta","novo contrato"]],
 ["/estoque/baixa",["baixa em estoque","baixa de estoque","dar baixa"]],
 ["/estoque/entrada",["entrada em estoque","entrada de estoque"]],
 ["/futebol",["programacao da semana","agenda","microciclo"]],
 ["/scouting",["scouting","mercado"]],
 ["/rh/alojamento",["alojamento","quartos"]],
 ["/comercial/comunicacao",["pauta","comunicacao","calendario editorial"]],
 ["/financeiro/executivo",["financeiro executivo","dre","resultado financeiro"]],
 ["/relatorios/consolidado",["relatorio consolidado","relatorios consolidados"]],
 ["/aprovacoes",["central de decisoes","aprovacoes"]],
 ["/operacao",["operacao de partidas","checklist"]],
];
export function localizarTela(pergunta:string,telas:TelaIA[]):TelaIA|null{
 const q=normalizar(pergunta);
 for(const [href,termos] of ROTAS)if(termos.some(t=>(" "+q+" ").includes(" "+t+" "))){const tela=telas.find(t=>t.href===href);if(tela)return tela;}
 const c=telas.map(t=>({t,n:normalizar(t.label)})).filter(x=>x.n.length>=4&&(" "+q+" ").includes(" "+x.n+" ")).sort((a,b)=>b.n.length-a.n.length);
 return c[0]?.t??null;
}
