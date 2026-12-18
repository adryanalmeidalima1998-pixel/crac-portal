import { passo as p, opcoes, type Modelo } from "./motor";
import { exigir, sha, type C } from "./base";
opcoes.jogo =
  "SELECT j.id,j.data::text||' · '||j.adversario nome FROM fut_jogos j JOIN fut_equipes e ON e.id=j.equipe_id WHERE e.entidade_id=$1 AND j.status<>'cancelado'";
const exe = "executivo",
  pre = "presidencia",
  leitura = "executivo,presidencia,comissao";
export async function agenda(c: C, id: string, e: string) {
  const j = (
    await c.query(
      "SELECT j.adversario,j.data::text dia,to_char(j.horario,'HH24:MI') hora,j.local,j.competicao,j.mando,j.equipe_id,j.status FROM fut_jogos j JOIN fut_equipes e ON e.id=j.equipe_id WHERE j.id=$1 AND e.entidade_id=$2 AND j.status<>'cancelado' FOR SHARE OF j",
      [id, e],
    )
  ).rows[0];
  exigir(j, "Partida cancelada ou fora do acesso.");
  return j;
}
export const delegacao: Modelo = {
  grupo: 15,
  nome: "Convocação e escalação",
  leitura,
  rota: "/operacao",
  texto:
    "Selecione o jogo da agenda e relacione cada atleta pela ficha. A aprovação interna vale para uma única versão do horário e da lista. Layouts oficiais aguardam homologação.",
  passos: [
    p(
      "",
      "rascunho",
      "Montar delegação",
      exe,
      "jogo:Partida:jogo|objeto:Referência interna|itinerario:Concentração e itinerário|retorno:Previsão de retorno:datetime-local|responsavel:Responsável:usuario",
    ),
    p(
      "rascunho,em montagem",
      "em montagem",
      "Relacionar atleta",
      "executivo,comissao",
      "atleta:Atleta:atleta|numero:Camisa:number|papel:Escalação:=titular,reserva|registro:Conferência de elegibilidade",
    ),
    p(
      "em montagem",
      "aprovada",
      "Aprovar relação",
      pre,
      "parecer:Decisão",
      true,
    ),
    p(
      "aprovada",
      "reaberta",
      "Reabrir por alteração",
      exe,
      "parecer:Alteração",
    ),
    p(
      "reaberta",
      "aprovada",
      "Revalidar escalação",
      pre,
      "parecer:Decisão",
      true,
    ),
    p(
      "aprovada",
      "retorno",
      "Confirmar retorno",
      exe,
      "parecer:Registro do retorno e prestação|relatorio:Relatório pós-jogo:file",
    ),
  ],
  async validar({ c, d, e, acao: a }) {
    const j = await agenda(c, d.jogo, e);
    const lista = JSON.parse(d.relacao || "[]") as {
      id: string;
      nome: string;
      camisa: number;
      papel: string;
    }[];
    if (a === "em montagem") {
      const r = (
        await c.query(
          "SELECT s.nome FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id WHERE v.equipe_id=$1 AND s.id=$2 AND v.inicio<=$3 AND (v.fim IS NULL OR v.fim>=$3) AND s.ativo",
          [j.equipe_id, d.atleta, j.dia],
        )
      ).rows[0];
      exigir(
        r &&
          Number.isInteger(+d.numero) &&
          +d.numero >= 1 &&
          +d.numero <= 999 &&
          !lista.some((l) => l.id === d.atleta || l.camisa === +d.numero),
        "Confira vínculo da equipe ou número repetido.",
      );
      lista.push({
        id: d.atleta,
        nome: r.nome,
        camisa: +d.numero,
        papel: d.papel,
      });
      exigir(
        lista.filter((l) => l.papel === "titular").length <= 11,
        "Mais de onze titulares.",
      );
      d.relacao = JSON.stringify(lista);
      d.convocados = lista
        .map((l) => l.camisa + " · " + l.nome + " (" + l.papel + ")")
        .join(", ");
    }
    if (a === "aprovada") {
      exigir(
        j.hora &&
          lista.length &&
          lista.filter((l) => l.papel === "titular").length === 11,
        "Confirme horário e onze titulares.",
      );
      d.versaoAgenda = sha(JSON.stringify(j));
    }
    if (a === "retorno") {
      exigir(j.status === "realizado", "Confirme o resultado na agenda.");
      d.confirmado = new Date().toISOString();
    }
  },
};
