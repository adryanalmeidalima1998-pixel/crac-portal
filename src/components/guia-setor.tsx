import Link from "next/link";
import { inicioPorPerfil } from "@/lib/inicio";
import { restritos, type Perfil } from "@/lib/permissoes";
import s from "./guia-setor.module.css";

type Etapa=[string,string,string];
const roteiros:Partial<Record<Perfil,Etapa[]>>={
  fisioterapia:[
    ["Identifique o atleta","Escolha o nome e a equipe em Atleta e equipe. Se um vínculo estiver faltando, peça a correção à TI antes de registrar.","/fisioterapia"],
    ["Registre a sessão","Confira data e turno. Escolha o atendimento realizado e toque em Registrar atendimento uma vez.","/fisioterapia"],
    ["Confira o lançamento","Veja se o registro apareceu em Meus últimos atendimentos. O boletim da planilha e os atendimentos são registros distintos. Não relance o boletim.","/fisioterapia#ultimos"]
  ],
  nutricao:[
    ["Confira as fichas de preparo","Procure a preparação antes de cadastrar. Se faltar, abra Nova ficha, indique os ingredientes e as quantidades e toque em Criar ficha.","/nutricao/fichas"],
    ["Monte o cardápio","Em Novo cardápio, informe a data, o público e as refeições. Selecione as fichas, confira as porções e toque em Criar cardápio.","/nutricao/cardapios"],
    ["Confira a operação","Revise o cardápio antes de publicar. Abra a data na cozinha e confira o planejamento com a equipe.","/nutricao/cozinha"]
  ],
  executivo:[
    ["Confira o elenco","Confira a temporada e a equipe. Abra a ficha pelo nome do atleta.","/futebol/profissional"],
    ["Revise a semana","Confira horários e locais antes de orientar a equipe.","/futebol/programacao"],
    ["Organize a partida","Abra o jogo e confira as tarefas, os responsáveis e as pendências da operação.","/operacao"]
  ],
  comissao:[
    ["Confira a programação","Selecione sua equipe e confira a semana de trabalho.","/futebol/programacao"],
    ["Prepare o treino","Localize a data e confira as sessões existentes antes de registrar outra.","/futebol/treinos"],
    ["Consulte a disponibilidade","Confira a equipe e a data do boletim. Encaminhe divergências ao DM.","/saude/disponibilidade"]
  ],
  saude:[
    ["Confira o elenco","Consulte a data do boletim e confira as divergências de identificação antes de usar a ficha.","/saude/disponibilidade"],
    ["Abra o registro do atleta","Confira o nome e o caso existente antes de lançar um atendimento. Registre dados clínicos apenas na área do DM.","/dm"],
    ["Revise o acompanhamento","Confira o lançamento na ficha. O boletim da planilha, por si só, não altera a liberação esportiva.","/saude/disponibilidade"]
  ],
  fisiologia:[
    ["Consulte as respostas","Confira a data, o turno e os atletas que responderam.","/fisiologia/bem-estar"],
    ["Confira a carga","Localize a equipe e o período para revisar as sessões registradas.","/fisiologia"],
    ["Revise a semana","Confira o resumo semanal e investigue sessões faltantes antes de consolidar.","/fisiologia/semanal"]
  ],
  cozinha:[
    ["Abra a data","Selecione o dia de produção e confirme o público da refeição.","/nutricao/cozinha"],
    ["Confira as refeições","Verifique os preparos e o número de porções do cardápio publicado.","/nutricao/cardapios"],
    ["Registre a produção","Informe as quantidades reais e confira o registro antes de repetir a operação.","/nutricao/cozinha"]
  ],
  admin:[
    ["Prepare os convites","Abra Convidar equipe. Cole os contatos, confira o login individual e escolha a entidade e o perfil.","/usuarios"],
    ["Confira cada pessoa","Encaminhe a mensagem em conversa privada. Antes de liberar, confirme a identidade por outro canal e a autorização da função.","/usuarios"],
    ["Revise os acessos","Confira a equipe da Fisioterapia e da Comissão Técnica. Revise a matriz se alguém precisar de outra área.","/configuracoes/permissoes"]
  ]
};
export function GuiaSetor({perfil,inteiro=false}:{perfil:Perfil;inteiro?:boolean}){
  const passos=roteiros[perfil];
  const lista=passos??(restritos.includes(perfil)?[
    ["Abra sua rotina","Confira sua entidade e escolha o tipo de protocolo disponível para sua função.","/rotina"],
    ["Acompanhe o protocolo","Confira o assunto e os dados antes de enviar. Consulte os registros recentes para acompanhar a resposta.","/rotina"]
  ]:inicioPorPerfil(perfil,true).atalhos.slice(0,3).map(({label,href},i)=>[label,["Confira a entidade e o período antes de começar.","Localize o registro pelo nome ou protocolo e confira se ele já existe.","Revise o andamento e encaminhe pendências ao responsável."][i],href]));
  const conteudo=<ol className={s.passos}>{lista.map(([titulo,descricao,link])=>
    <li key={titulo}><Link href={link}>{titulo} <span aria-hidden>↗</span></Link><p>{descricao}</p></li>)}</ol>;
  return inteiro?conteudo:<details className={s.guia}><summary>Primeiros passos · Como usar meu setor</summary>
    {conteudo}<Link href="/primeiros-passos">Trocar de aparelho e revisar sessões</Link></details>;
}
