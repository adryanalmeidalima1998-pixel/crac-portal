import {restritos} from "@/lib/permissoes";
import { passo as p, type Modelo } from "./motor";
import { exigir,hoje } from "./base";
import { PERFIS } from "../auth";
export const sugestao: Modelo = {
  nome: "Sugestões internas",
  grupo: 19,
  leitura: "admin",
  privado: true,
  texto:
    "Use para dúvidas, problemas e melhorias do portal. Oculte dados pessoais nas imagens. Denúncias de integridade exigem o canal próprio aprovado. O protocolo identifica o solicitante e não envia dados a terceiros.",
  passos: [
    p(
      "",
      "aberto",
      "Abrir sugestão",
      Object.keys(PERFIS).filter(k=>k!=="fisioterapia"&&!restritos.includes(k)).join(","),
      "objeto:Resumo|assunto:Tipo:=dúvida,sugestão,problema,melhoria|pagina:Módulo ou página|urgencia:Prioridade percebida:=normal,alta,urgente|contexto:Contexto:area|dispositivo:Dispositivo|imagem:Imagem sem dados sensíveis:file:?",
    ),
    p(
      "aberto",
      "triagem",
      "Iniciar triagem",
      "admin",
      "responsavel:Responsável:usuario|interno:Comentário privado:area",
    ),
    p(
      "triagem",
      "planejado",
      "Planejar entrega",
      "admin",
      "prazo:Prazo:date|resposta:Resposta ao solicitante",
    ),
    p(
      "planejado",
      "em andamento",
      "Iniciar execução",
      "admin",
      "interno:Comentário privado",
    ),
    p(
      "em andamento",
      "resolvido",
      "Confirmar entrega",
      "admin",
      "versaoEntrega:Versão entregue|resposta:Resposta ao solicitante:area",
    ),
    ...["duplicado", "rejeitado"].map((a) =>
      p(
        "triagem,planejado,em andamento",
        a,
        "Marcar como " + a,
        "admin",
        "resposta:Motivo e orientação:area",
      ),
    ),
  ],
  async validar({ d, c, e }) {
    if (d.responsavel)
      exigir(
        (
          await c.query(
            "SELECT 1 FROM usuarios WHERE id=$1 AND perfil='admin' AND ativo",
            [d.responsavel],
          )
        ).rowCount,
        "Selecione administrador habilitado.",
      );
  },
};
export const entrevista: Modelo = {
  nome: "Consulta rápida para entrevista",
  grupo: 19,
  leitura: "presidencia",
  rota: "/futebol/profissional",
  texto:
    "Somente informações institucionais liberadas. Revise o rascunho e a fonte. Não inclua dados médicos ou de negociação.",
  passos: [
    p(
      "",
      "pendente",
      "Propor informe",
      "comercial",
      "objeto:Assunto público|jogo:Jogo:jogo:?|atleta:Atleta:atleta:?|publico:Informação institucional liberada:area|fonte:Fonte autorizada|validade:Revisão até:date",
    ),
    p(
      "pendente",
      "liberado",
      "Liberar rascunho de entrevista",
      "presidencia",
      "parecer:Confirmação institucional",
      true,
    ),
  ],
  async validar({ d, c, e, acao }) {
    exigir(
      !/diagn[oó]stico|prontu[aá]rio|sal[aá]rio|remunera|cpf|\d{8}/i.test(
        d.publico,
      ) && d.publico.length <= 350,
      "Revise o texto institucional curto.",
    );
    exigir(d.validade>=hoje(),"Atualize a validade da informação.");
    if (acao === "liberado") {
      const a = d.atleta
        ? (
            await c.query(
              "SELECT s.nome,s.posicao FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id JOIN fut_equipes f ON f.id=v.equipe_id WHERE s.id=$1 AND f.entidade_id=$2",
              [d.atleta, e],
            )
          ).rows[0]
        : null;
      exigir(!d.atleta || a, "Confira a equipe do atleta.");
      d.rascunho = (a ? a.nome + " · " + a.posicao + ". " : "") + d.publico;
    }
  },
};
