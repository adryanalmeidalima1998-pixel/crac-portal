import type { Perfil } from "./permissoes";
export const STATUS_OPERACAO={pendente:"Pendente",em_andamento:"Em andamento",concluido:"Concluído",bloqueado:"Bloqueado",dispensado:"Não se aplica"} as const;
export type StatusOperacao=keyof typeof STATUS_OPERACAO;
export const DEPARTAMENTOS={
 logistica:"Transporte e deslocamento",hotel:"Hospedagem e concentração",nutricao:"Alimentação e hidratação",rouparia:"Rouparia e materiais esportivos",saude:"Departamento médico e fisioterapia",supervisao:"Supervisão de futebol",arena:"Operação da Arena Rifertil",seguranca:"Segurança e atendimento ao público",comercial:"Comercial e marketing",comunicacao:"Comunicação e CRAC TV",financeiro:"Financeiro",posjogo:"Operação pós-jogo"
} as const;
export type Departamento=keyof typeof DEPARTAMENTOS;
const papeis:Record<Departamento,Perfil[]>={logistica:["administrativo","compras"],hotel:["administrativo","compras"],nutricao:["nutricao","cozinha"],rouparia:["almoxarifado"],saude:["saude","fisiologia"],supervisao:["comissao","juridico"],arena:["administrativo"],seguranca:["administrativo"],comercial:["comercial"],comunicacao:["comercial"],financeiro:["financeiro"],posjogo:["comissao","saude","nutricao","cozinha","almoxarifado","administrativo","financeiro","comercial"]};
export const gerenciaOperacao=(p:Perfil)=>["admin","presidencia","executivo"].includes(p);
export const departamentosDe=(p:Perfil)=>Object.keys(DEPARTAMENTOS).filter(d=>gerenciaOperacao(p)||papeis[d as Departamento].includes(p)) as Departamento[];
export const podeOperacao=(p:Perfil)=>departamentosDe(p).length>0;
export type ModeloTarefa={chave:string;departamento:Departamento;titulo:string;offset_horas:number;somente_casa?:boolean};
const grupo=(departamento:Departamento,offset_horas:number,titulos:string[],somente_casa=false):ModeloTarefa[]=>titulos.map((titulo,i)=>({chave:departamento+"-"+offset_horas+"-"+i,departamento,titulo,offset_horas,somente_casa}));
export const MODELO_OPERACAO:ModeloTarefa[]=[
 ...grupo("logistica",-168,["Planejar itinerário, paradas, horários de saída e retorno","Confirmar ônibus, motorista e veículos de apoio","Orçar pedágios e despesas de viagem"]),
 ...grupo("logistica",-24,["Conferir revisão mecânica, limpeza e abastecimento","Confirmar relação da delegação e transporte dos materiais"]),
 ...grupo("hotel",-168,["Reservar hotel e confirmar condições de hospedagem","Confirmar sala de preleção, espaço de fisioterapia e armazenamento"]),
 ...grupo("hotel",-24,["Distribuir quartos e confirmar check-in/check-out","Definir descanso e concentração"]),
 ...grupo("nutricao",-120,["Planejar café, almoço, lanche pré-jogo, pós-jogo e alimentação da viagem","Confirmar água, isotônicos, frutas, gelo e suplementação orientada"]),
 ...grupo("nutricao",-4,["Conferir refeições, hidratação e acondicionamento"]),
 ...grupo("rouparia",-72,["Separar uniformes oficiais e reservas, goleiros, comissão e viagem","Conferir coletes, bolas, meiões, calções, toalhas, garrafas e caixas térmicas"]),
 ...grupo("rouparia",-4,["Conferir materiais de aquecimento, lavagem e recolhimento"]),
 ...grupo("saude",-120,["Confirmar médico, fisioterapeuta, massagista e hospital de referência","Conferir medicamentos autorizados, maleta, bandagens e proteção"]),
 ...grupo("saude",-4,["Conferir maca, equipamentos de recuperação e atendimento","Confirmar ambulância conforme exigências da competição"]),
 ...grupo("supervisao",-72,["Conferir BID, suspensões e regularidade dos atletas","Conferir documentos, convocados e credenciais","Comunicar Federação, clube adversário e delegado da partida","Conferir uniformes, horários oficiais e regulamento"]),
 ...grupo("supervisao",-2,["Confirmar elenco e documentação para a escalação oficial"]),
 ...grupo("supervisao",2,["Conferir súmula e ocorrências da partida"]),
 ...grupo("arena",-120,["Planejar manutenção do gramado, iluminação, som, placar e internet","Conferir gerador quando necessário e abastecimento de água"],true),
 ...grupo("arena",-4,["Conferir marcação, traves, redes, bandeirinhas e bancos","Limpar vestiários, arquibancadas e banheiros","Preparar vestiários da arbitragem e visitante e áreas institucionais"],true),
 ...grupo("seguranca",-120,["Contratar segurança, articular PM, bombeiros e ambulância","Conferir laudos e autorizações exigíveis"],true),
 ...grupo("seguranca",-2,["Confirmar bilheteiros, porteiros, orientadores e controle de acesso","Conferir estacionamento, separação de torcidas e abertura dos portões"],true),
 ...grupo("seguranca",2,["Fechar portões e registrar ocorrências"],true),
 ...grupo("comercial",-72,["Conferir propriedades comerciais e marcas de patrocinadores","Planejar ativações, promoções e ingressos institucionais"]),
 ...grupo("comercial",-2,["Conferir CRAC Store, sócio-torcedor, praça de alimentação e recepção de convidados"],true),
 ...grupo("comercial",2,["Registrar evidências fotográficas das entregas e ativações"]),
 ...grupo("comunicacao",-72,["Planejar divulgação pré-jogo, credenciamento e equipe de foto/vídeo","Conferir autorização e estrutura de transmissão da CRAC TV"]),
 ...grupo("comunicacao",-2,["Preparar material da escalação; liberar somente após autorização oficial"]),
 ...grupo("comunicacao",2,["Registrar entrevistas, redes sociais, resultado e bastidores"]),
 ...grupo("financeiro",-168,["Definir orçamento da partida e adiantamentos"]),
 ...grupo("financeiro",-120,["Confirmar pagamentos de hospedagem, alimentação, transporte e prestadores","Conferir segurança, taxas e despesas da competição"]),
 ...grupo("financeiro",48,["Fechar bilheteria e prestação de contas individual da partida"]),
 ...grupo("posjogo",2,["Providenciar refeição e recuperação dos atletas","Recolher e conferir materiais e preparar retorno","Lavar uniformes e limpar o estádio quando aplicável"]),
 ...grupo("posjogo",48,["Relatório de ocorrências e avaliação operacional","Consolidar relatório médico operacional sem dados clínicos","Confirmar fechamento financeiro e comercial"])
];
export function tarefasParaMando(mando:string){return MODELO_OPERACAO.filter(t=>!t.somente_casa||mando==="casa");}
/** Datas locais de Brasília: quando o jogo não tem horário, exibe apenas a data prevista. */
export function prazoTarefa(data:string,horario:string|null,offset:number){
 const base=new Date(data+"T"+(horario?horario.slice(0,5):"12:00")+":00Z");
 base.setUTCHours(base.getUTCHours()+offset);
 const iso=base.toISOString();
 return horario?iso.slice(0,16):iso.slice(0,10);
}
export function resumoOperacao(tarefas:{status:StatusOperacao}[]){
 const total=tarefas.filter(t=>t.status!=="dispensado").length,concluidas=tarefas.filter(t=>t.status==="concluido").length;
 return {total,concluidas,bloqueadas:tarefas.filter(t=>t.status==="bloqueado").length,pct:total?Math.round(concluidas/total*100):tarefas.length?100:0};
}

/** Próximos compromissos reais: partidas adiadas, canceladas ou encerradas não entram na fila. */
export function proximosJogosOperacionais<T extends {data:string;horario:string|null;status:string}>(jogos:T[],hoje:string){
 return jogos.filter(j=>j.data>=hoje&&j.status==="agendado").sort((a,b)=>(a.data+(a.horario??"24:00")).localeCompare(b.data+(b.horario??"24:00")));
}

/** O progresso usa os registros da partida; antes de abrir, mostra somente o modelo aplicável. */
export function setoresOperacao(mando:string,aberto:boolean,tarefas:{departamento:Departamento;status:StatusOperacao}[]){
 const modelo=tarefasParaMando(mando);
 return (Object.keys(DEPARTAMENTOS) as Departamento[]).flatMap(departamento=>{
  const previstas=modelo.filter(t=>t.departamento===departamento).length;
  const registros=tarefas.filter(t=>t.departamento===departamento);
  if(aberto?!registros.length:!previstas)return [];
  return [{departamento,previstas,aberto,...resumoOperacao(registros)}];
 });
}
