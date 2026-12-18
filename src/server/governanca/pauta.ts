import { passo as p, type Modelo } from "./motor";
import { exigir, hoje } from "./base";
export const temas = [
  "Entidades e contas",
  "Autonomia do futebol",
  "Sigilo médico",
  "Cotações",
  "Vencimento do fornecedor",
  "Tesouraria",
  "Fomento e certidões",
  "Regras e integrações",
];
export const pauta: Modelo = {
  nome: "Decisões da Presidência",
  grupo: 19,
  leitura: "admin,presidencia,financeiro,juridico",
  texto:
    "Registre as definições da reunião por entidade. A validação documenta a decisão. Alterações de política, perfil e integrações passam pela configuração própria de cada módulo.",
  passos: [
    p(
      "",
      "em análise",
      "Registrar proposta",
      "financeiro,juridico,admin",
      "objeto:Assunto:=" +
        temas.join(",") +
        "|proposta:Decisão proposta e alternativas:area|responsavel:Responsável:usuario|prazo:Prazo:date|referencia:Documento ou protocolo",
    ),
    p(
      "em análise",
      "devolvida",
      "Pedir correção",
      "presidencia",
      "parecer:Motivo",
      true,
    ),
    p(
      "devolvida",
      "em análise",
      "Ajustar proposta",
      "financeiro,juridico,admin",
      "proposta:Texto revisado:area|referencia:Documento ou protocolo|prazo:Prazo:date",
    ),
    p(
      "em análise",
      "validado",
      "Registrar decisão",
      "presidencia",
      "parecer:Decisão fundamentada:area|data:Data da decisão:date|ato:Documento aprovado:file",
      true,
    ),
    p(
      "validado",
      "implantada",
      "Anexar teste de implantação",
      "admin,financeiro,juridico",
      "resultado:Resultado e responsável:area|teste:Evidência:file",
    ),
  ],
  async validar({ d, acao }) {
    exigir(!d.data || d.data <= hoje(), "Confira a data da decisão.");
    if (acao === "em análise")
      exigir(d.prazo >= hoje(), "Confira o prazo da revisão.");
  },
};
export const piloto: Modelo = {
  nome: "Validação operacional",
  grupo: 19,
  leitura: "admin,presidencia",
  texto:
    "Use dados sintéticos. Teste os acessos, a compra até o extrato, a contratação até a partida e por último a automação. Registre qualquer diferença antes da liberação.",
  passos: [
    p(
      "",
      "planejado",
      "Abrir rodada de testes",
      "admin",
      "objeto:Versão do portal|responsavel:Responsável:usuario|prazo:Data alvo:date",
    ),
    ...[
      "Acessos e rotina",
      "Compra e prestação",
      "Contratação e partida",
      "Automação e contingência",
    ].map((l, i) =>
      p(
        i ? "etapa " + i : "planejado",
        "etapa " + (i + 1),
        "Conferir " + l,
        "admin",
        "teste" +
          i +
          ":Cenários executados e resultado:area|prova" +
          i +
          ":Evidências sem dados reais:file",
      ),
    ),
    p(
      "etapa 4",
      "validado",
      "Registrar aceite operacional",
      "presidencia",
      "parecer:Conclusões e ressalvas:area",
      true,
    ),
  ],
  async validar() {},
};
