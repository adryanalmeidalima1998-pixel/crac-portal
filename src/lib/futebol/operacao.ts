import type { Perfil } from "@/lib/permissoes";

export const marcos = [
  ["7 dias antes", -168],
  ["5 dias antes", -120],
  ["3 dias antes", -72],
  ["1 dia antes", -24],
  ["4 horas antes", -4],
  ["2 horas antes", -2],
  ["Durante o jogo", 0],
  ["Até 2 horas após", 2],
  ["Até 48 horas após", 48],
] as const;

type Frente = {
  nome: string;
  perfis: Perfil[];
  casa?: boolean;
  tarefas: [number, string][];
};
export const frentes: Record<string, Frente> = {
  transporte: {
    nome: "Transporte e deslocamento",
    perfis: ["administrativo"],
    tarefas: [
      [0, "Planejar itinerário, paradas, pedágios e despesas"],
      [1, "Confirmar empresa, ônibus, motorista e veículo de apoio"],
      [2, "Conferir revisão, limpeza e abastecimento com o fornecedor"],
      [3, "Confirmar saída, retorno, passageiros e embarque dos materiais"],
    ],
  },
  hotel: {
    nome: "Hospedagem e concentração",
    perfis: ["administrativo", "alojamento"],
    tarefas: [
      [0, "Reservar hotel e definir diárias"],
      [1, "Confirmar check-in, check-out e distribuição dos quartos"],
      [1, "Reservar sala de preleção, espaço de fisioterapia e depósito"],
      [3, "Informar horários de descanso e concentração"],
    ],
  },
  alimentacao: {
    nome: "Alimentação e hidratação",
    perfis: ["nutricao", "cozinha"],
    tarefas: [
      [1, "Confirmar refeições e quantidades com cozinha, hotel e viagem"],
      [
        3,
        "Organizar café da manhã, almoço, lanche pré-jogo e refeição pós-jogo",
      ],
      [3, "Separar água, isotônicos, frutas, gelo e suplementação orientada"],
    ],
  },
  rouparia: {
    nome: "Rouparia e materiais",
    perfis: ["almoxarifado"],
    tarefas: [
      [2, "Conferir uniformes oficiais, reservas, goleiros, comissão e viagem"],
      [
        2,
        "Separar coletes, bolas, meiões, calções, toalhas, garrafas e caixas térmicas",
      ],
      [4, "Conferir materiais de aquecimento, recolhimento e lavagem"],
    ],
  },
  dm: {
    nome: "DM, fisioterapia e farmácia",
    perfis: ["saude"],
    tarefas: [
      [
        1,
        "Confirmar médico, fisioterapeuta, massagista e hospital de referência",
      ],
      [
        2,
        "Conferir maleta, medicamentos autorizados, lotes, validade e bandagens",
      ],
      [3, "Separar maca e equipamentos de atendimento e recuperação"],
      [4, "Confirmar ambulância e equipe de atendimento conforme a partida"],
    ],
  },
  supervisao: {
    nome: "Supervisão e Federação",
    perfis: ["comissao"],
    tarefas: [
      [2, "Conferir BID, inscrições, suspensões e documentação"],
      [3, "Fechar convocados e credenciamento da delegação"],
      [3, "Confirmar uniformes e horário oficial com Federação e adversário"],
      [4, "Identificar delegado e conferir documentos e prazos da competição"],
      [6, "Acompanhar súmula e ocorrências oficiais"],
    ],
  },
  arena: {
    nome: "Arena Rifertil",
    perfis: ["administrativo"],
    casa: true,
    tarefas: [
      [2, "Preparar gramado, marcação, redes, traves e bandeirinhas"],
      [4, "Conferir bancos e vestiários do CRAC, visitante e arbitragem"],
      [
        4,
        "Inspecionar limpeza das arquibancadas, banheiros e abastecimento de água",
      ],
      [
        4,
        "Testar iluminação, som, placar, internet e gerador quando necessário",
      ],
      [4, "Preparar espaços de autoridades e patrocinadores"],
    ],
  },
  seguranca: {
    nome: "Segurança e atendimento ao público",
    perfis: ["administrativo"],
    casa: true,
    tarefas: [
      [
        1,
        "Confirmar segurança privada, PM, Bombeiros e apoio médico aplicável",
      ],
      [2, "Conferir laudos, autorizações e separação de torcidas"],
      [5, "Posicionar bilheteiros, porteiros e orientadores"],
      [5, "Organizar acessos, estacionamento e abertura dos portões"],
      [7, "Confirmar fechamento dos portões"],
    ],
  },
  comercial: {
    nome: "Comercial e marketing",
    perfis: ["comercial"],
    tarefas: [
      [1, "Conferir propriedades e contrapartidas contratadas para o jogo"],
      [4, "Conferir marcas, loja, atendimento ao sócio e praça de alimentação"],
      [
        5,
        "Receber patrocinadores, convidados e controlar ingressos institucionais",
      ],
      [6, "Executar ativações de intervalo e ações promocionais"],
      [8, "Anexar fotos e comprovantes às entregas comerciais no CRM"],
    ],
  },
  imprensa: {
    nome: "Comunicação e CRAC TV",
    perfis: ["comunicacao", "comercial"],
    tarefas: [
      [
        2,
        "Organizar credenciamento, fotógrafos, vídeo e transmissão autorizada",
      ],
      [4, "Preparar divulgação pré-jogo e canais da escalação oficial"],
      [6, "Cobrir entrevistas, bastidores, substituições e redes sociais"],
      [7, "Divulgar resultado e organizar entrevistas pós-jogo"],
    ],
  },
  financeiro: {
    nome: "Financeiro",
    perfis: ["financeiro"],
    tarefas: [
      [0, "Definir orçamento e adiantamentos da partida"],
      [1, "Conferir custos de transporte, hotel e alimentação"],
      [7, "Apurar bilheteria, segurança, prestadores e taxas da competição"],
      [8, "Fechar receitas, despesas e prestação de contas por partida"],
    ],
  },
  pos: {
    nome: "Encerramento pós-jogo",
    perfis: ["administrativo", "comissao"],
    tarefas: [
      [7, "Confirmar refeição, recuperação e retorno da delegação"],
      [7, "Conferir devolução de materiais, lavagem e limpeza do estádio"],
      [8, "Consolidar ocorrências e confirmar relatório médico no DM"],
      [8, "Concluir fechamento comercial e financeiro e avaliar a operação"],
    ],
  },
};
export const coordena = (perfil: Perfil) =>
  ["admin", "presidencia", "executivo"].includes(perfil);
export const acessaFrente = (perfil: Perfil, frente: Frente) =>
  coordena(perfil) || frente.perfis.includes(perfil);
export const temOperacao = (perfil: Perfil) =>
  Object.values(frentes).some((f) => acessaFrente(perfil, f));
export function tarefasDoJogo(mando: string) {
  return Object.entries(frentes)
    .filter(([, f]) => !f.casa || mando === "casa")
    .flatMap(([setor, f]) =>
      f.tarefas.map(([marco, titulo], i) => ({
        chave: setor + "-" + (i + 1),
        setor,
        marco,
        titulo,
      })),
    );
}
