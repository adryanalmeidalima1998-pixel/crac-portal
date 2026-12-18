import { passo as p, type Modelo } from "./motor";
import { exigir } from "./base";
import { CLUBE_ID } from "@/scouting/context";
export function nota(nivel: number, projecao: number, peso: number) {
  exigir(
    [nivel, projecao, peso].every(Number.isFinite) && peso >= 0 && peso <= 100,
    "Peso ou avaliação inválida.",
  );
  return Math.round((nivel * peso + projecao * (100 - peso)) * 100) / 10000;
}
export const selecao: Modelo = {
  nome: "Alternativas por vaga",
  grupo: 20,
  leitura: "presidencia,executivo",
  rota: "/scouting",
  texto:
    "Consulta apenas ao acervo local autorizado. A pontuação pondera avaliações técnicas registradas. Sem salário confirmado, o custo continua a verificar. A proposta é uma decisão humana.",
  passos: [
    p(
      "",
      "estudo",
      "Comparar candidatos",
      "executivo",
      "objeto:Perfil desejado|vaga:Vaga planejada:vaga|posicao:Grupo de posição no scouting|liga:Liga:text:?|pe:Pé:text:?|minutos:Amostra mínima de minutos:number|peso:Peso do nível atual de 0 a 100:number",
    ),
    p(
      "estudo",
      "estudo",
      "Conferir custo de alternativa",
      "executivo",
      "candidato:Identificador do candidato|valor:Custo integral estimado da vaga:number|teto:Limite de comparação no período:number|periodo:Período e componentes|origem:Fonte autorizada e data da informação",
    ),
    p(
      "estudo",
      "avaliada",
      "Registrar decisão técnica",
      "executivo",
      "escolha:Identificador do candidato|parecer:Justificativa, risco e limitações:area|relatorio:Parecer:file:?",
    ),
  ],
  async validar({ c, d, acao }) {
    if (acao === "estudo" && d.candidatos !== undefined) {
      exigir(
        !!d.candidato &&
          d.candidatos.split(",").includes(d.candidato) &&
          +d.valor > 0 &&
          +d.teto > 0,
        "Revise candidato, custo e limite.",
      );
      const chave = "custo_" + d.candidato;
      d[chave] =
        "R$ " +
        d.valor +
        " / teto de simulação R$ " +
        d.teto +
        " · " +
        d.periodo +
        " · " +
        d.origem +
        " · " +
        (+d.valor <= +d.teto ? "dentro da referência" : "acima da referência");
      d.alternativas = d.alternativas
        .split("\n")
        .map((l) =>
          l.startsWith(d.candidato + " · ")
            ? l.split(" · custo ")[0] + " · custo " + d[chave]
            : l,
        )
        .join("\n");
      return;
    }
    if (acao === "avaliada") {
      d.custoEscolha =
        d["custo_" + d.escolha] || "Pendente de confirmação. Não reservar.";
      exigir(
        (d.candidatos || "").split(",").includes(d.escolha),
        "Escolha uma alternativa do estudo.",
      );
      return;
    }
    exigir(+d.peso <= 100, "Peso acima de 100.");
    const rs = (
      await c.query(
        `SELECT a.id,a.name,a.team,a.minutes,a.matches,l.name liga,b.season,r.level_now,r.projection,r.confidence FROM scout_players a JOIN scout_datasets b ON b.id=a.dataset_id JOIN scout_leagues l ON l.id=b.league_id LEFT JOIN LATERAL(SELECT level_now,projection,confidence FROM scout_reports WHERE player_key=a.player_key AND tenant_id=l.tenant_id ORDER BY updated_at DESC LIMIT 1) r ON true WHERE l.tenant_id=$1 AND lower(a.pos_group::text)=lower($2) AND a.minutes>=$3 AND ($4::text IS NULL OR lower(l.name)=lower($4)) AND ($5::text IS NULL OR lower(a.foot::text)=lower($5)) ORDER BY a.minutes DESC,a.id LIMIT 40`,
        [CLUBE_ID, d.posicao, d.minutos, d.liga || null, d.pe || null],
      )
    ).rows;
    d.candidatos = rs.map((x) => x.id).join(",");
    d.fonte = process.env.BASE_RADAR_DATABASE_URL
      ? "Somente dados locais consultados"
      : "Base Radar indisponível · somente dados locais";
    d.alternativas =
      rs
        .map((x) => {
          const valor =
            x.level_now != null &&
            x.projection != null &&
            Number.isFinite(+x.level_now) &&
            Number.isFinite(+x.projection)
              ? nota(+x.level_now, +x.projection, +d.peso)
              : null;
          return {
            valor,
            linha: [
              x.id,
              x.name,
              x.liga,
              x.season,
              x.team,
              x.minutes + " min",
              x.matches + " jogos",
              "atual " + (x.level_now ?? "—"),
              "projeção " + (x.projection ?? "—"),
              "nota " + (valor ?? "pendente"),
              "custo a verificar",
            ].join(" · "),
          };
        })
        .sort((a, b) => (b.valor ?? -1) - (a.valor ?? -1))
        .map((x) => x.linha)
        .join("\n") || "Nenhuma alternativa compatível no acervo local.";
  },
};
