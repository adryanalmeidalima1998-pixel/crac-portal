import "server-only";
import { z } from "zod";
import { query, one, transaction } from "./db";
import { idsEntidades } from "./entidades";
import { minhasEquipes, podeFut } from "./futebol/elenco";
import { permite, type Perfil } from "@/lib/permissoes";
import type { Usuario } from "./auth";
import { hojeBR } from "@/lib/periodo";
import { indicadores, type Participacao } from "@/lib/atletas/indicadores";
import { moeda, data } from "@/lib/format";
import { SITUACOES, type Situacao } from "@/lib/saude/disponibilidade";
import { auditar, ErroRotina } from "./rotinas";

export const acessaPerfil = (p: Perfil) =>
  [
    "admin",
    "presidencia",
    "executivo",
    "comissao",
    "saude",
    "fisiologia",
    "nutricao",
    "financeiro",
    "juridico",
    "alojamento",
    "administrativo",
    "rh",
    "almoxarifado",
  ].includes(p);
export const competencia = (s?: string) =>
  s === undefined
    ? hojeBR().iso.slice(0, 7)
    : /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && Number(s.slice(0, 4)) >= 1900
      ? s
      : null;
async function equipes(u: Usuario) {
  if (!acessaPerfil(u.perfil)) return [];
  if (u.perfil === "comissao") return (await minhasEquipes(u)).map((e) => e.id);
  return (
    await query<{ id: string }>(
      "SELECT id FROM fut_equipes WHERE entidade_id=ANY($1)",
      [await idsEntidades(u)],
    )
  ).map((e) => e.id);
}
export async function diretorio(
  u: Usuario,
  busca = "",
  id: number | null = null,
) {
  const eq = await equipes(u);
  return query<{
    id: number;
    nome: string;
    posicao: string | null;
    numero: number | null;
    ativo: boolean;
    equipe: string;
    parceiro_id: string | null;
    contrato_fim: string | null;
  }>(
    `SELECT s.id,s.nome,s.posicao,s.numero,s.ativo,s.parceiro_id,s.contrato_fim::text,e.nome equipe FROM squad s JOIN LATERAL
 (SELECT equipe_id,fim FROM fut_vinculos WHERE atleta_id=s.id ORDER BY inicio DESC,fim DESC NULLS FIRST,criado_em DESC LIMIT 1) v ON true JOIN fut_equipes e ON e.id=v.equipe_id
 WHERE e.id=ANY($1) AND ($2::int IS NULL OR s.id=$2) AND ($3='' OR strpos(lower(s.nome),lower($3))>0) AND ($4 OR v.fim IS NULL) ORDER BY s.ativo DESC,s.nome,s.id`,
    [eq, id, busca.trim().slice(0, 120), u.perfil !== "comissao"],
  );
}
const jogosSql = `FROM fut_jogos j LEFT JOIN fut_participacoes p ON p.jogo_id=j.id AND p.atleta_id=$1
 WHERE j.status='realizado' AND j.equipe_id=ANY($3) AND j.data >= $2::date AND j.data<($2::date+interval '1 month')
 AND EXISTS(SELECT 1 FROM fut_vinculos v WHERE v.atleta_id=$1 AND v.equipe_id=j.equipe_id AND v.inicio<=j.data AND (v.fim IS NULL OR v.fim>=j.data))`;
type Jogo = Participacao & {
  id: string;
  dia: string;
  adversario: string;
  versao: number;
};
export type Secao = { titulo: string; campos: [string, string][] };
const fmt = (n: number | null, casas = 1) =>
  n === null
    ? "Sem base"
    : n.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const valor = (n: number | null) => (n === null ? "Sem base" : moeda(n));
export async function ficha(u: Usuario, id: number, mes: string) {
  if (
    !competencia(mes) ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    id > 2147483647
  )
    return null;
  const [a] = await diretorio(u, "", id);
  if (!a) return null;
  const eq = await equipes(u),
    ents = await idsEntidades(u),
    inicio = mes + "-01";
  const secoes: Secao[] = [];
  const sec = (titulo: string, campos: [string, string][]) =>
    secoes.push({ titulo, campos });
  const vinculos = await query(
    "SELECT e.nome,v.temporada,v.inicio::text inicio,v.fim::text fim FROM fut_vinculos v JOIN fut_equipes e ON e.id=v.equipe_id WHERE v.atleta_id=$1 AND e.id=ANY($2) ORDER BY v.inicio DESC",
    [id, eq],
  );
  sec(
    "Trajetória no clube",
    vinculos.map((v) => [
      v.nome + " · " + v.temporada,
      data(v.inicio) + " a " + (v.fim ? data(v.fim) : "em aberto"),
    ]),
  );
  const esportivo =
    podeFut(u, "ver") ||
    permite(u.perfil, "sau.saude", "fisiologia") ||
    u.perfil === "financeiro";
  const jogos = esportivo
    ? await query<Jogo>(
        "SELECT j.id,j.data::text dia,j.adversario,p.minutos,p.situacao,p.gols,p.assistencias,coalesce(p.versao,0) versao " +
          jogosSql +
          " ORDER BY j.data,j.id",
        [id, inicio, eq],
      )
    : [];
  const fin = permite(u.perfil, "fin.titulos", "ver");
  const folha = fin
    ? await one<{
        remuneracao: number | null;
        moradia: number | null;
        fechado: boolean;
        clt: number | null;
        imagem: number | null;
      }>(
        `SELECT i.remuneracao::float,(componentes->>'moradia')::float moradia,(componentes->>'clt')::float clt,(componentes->>'imagem')::float imagem,m.fechado
 FROM folha_itens i JOIN folha_meses m ON m.id=i.mes_id WHERE i.atleta_id=$1 AND m.competencia=$2 AND NOT fora_do_total`,
        [id, inicio],
      )
    : null;
  const k = indicadores(jogos, folha?.remuneracao ?? null);
  if (esportivo)
    sec("Utilização no mês", [
      ["Partidas conferidas", k.registrados + " de " + jogos.length],
      [
        "Jogos disputados",
        k.registrados ? String(k.disputados) : "Sem apuração",
      ],
      [
        "Titularidades",
        k.registrados ? String(k.titularidades) : "Sem apuração",
      ],
      [
        "Minutos registrados",
        k.registrados ? String(k.minutos) : "Sem apuração",
      ],
      ["Minutos por aparição", fmt(k.media)],
      [
        "Presença nos jogos da equipe",
        k.utilizacao === null ? "Sem base" : fmt(k.utilizacao) + "%",
      ],
      [
        "Gols / assistências",
        k.registrados ? k.gols + " / " + k.assistencias : "Sem apuração",
      ],
      ["Participações em gol por 90 min", fmt(k.participacoes90, 2)],
    ]);
  if (fin)
    sec("Remuneração e utilização", [
      [
        "Folha da competência",
        folha
          ? folha.fechado
            ? "Fechada"
            : "Em aberto · valores provisórios"
          : "Sem linha vinculada",
      ],
      ["Remuneração da folha", valor(folha?.remuneracao ?? null)],
      ["Componente CLT", valor(folha?.clt ?? null)],
      ["Direito de imagem", valor(folha?.imagem ?? null)],
      ["Auxílio-moradia", valor(folha?.moradia ?? null)],
      ["Remuneração por minuto", valor(k.custoMinuto)],
      ["Remuneração por jogo disputado", valor(k.custoJogo)],
      ["Remuneração por 90 minutos", valor(k.custo90)],
    ]);
  if (fin || ["executivo", "juridico"].includes(u.perfil)) {
    const contratos = await query(
      "SELECT k.numero,k.status,k.vigencia_inicio::text inicio,k.vigencia_fim::text fim,t.nome tipo FROM fut_contratos_atleta f JOIN jur_contratos k ON k.id=f.contrato_id JOIN jur_tipos t ON t.id=k.tipo_id WHERE f.atleta_id=$1 AND k.entidade_id=ANY($2) ORDER BY k.vigencia_inicio DESC",
      [id, ents],
    );
    sec("Contratos e vínculo", [
      [
        "Término no cadastro esportivo",
        a.contrato_fim ? data(a.contrato_fim) : "Sem data",
      ],
      ...contratos.map(
        (c) =>
          [
            c.numero + " · " + c.tipo,
            c.status +
              " · " +
              data(c.inicio) +
              " a " +
              (c.fim ? data(c.fim) : "indeterminado"),
          ] as [string, string],
      ),
    ]);
  }
  const args = [id, inicio];
  const periodo =
    " BETWEEN $2::date AND (($2::date+interval '1 month')::date-1)";
  if (permite(u.perfil, "sau.saude", "fisiologia")) {
    const g = await one(
      "SELECT count(*)::int sessoes,sum(g.distancia)::float distancia,sum(g.hsr)::float hsr,sum(g.n_sprints)::int sprints,max(g.vel_max)::float maxima FROM fis_gps g JOIN fis_sessoes s ON s.id=g.sessao_id WHERE g.atleta_id=$1 AND g.bloco='' AND s.data" +
        periodo +
        " AND s.equipe_id=ANY($3)",
      [...args, eq],
    );
    sec("GPS no mês", [
      ["Sessões com GPS", String(g?.sessoes ?? 0)],
      ["Distância total (m)", fmt(g?.distancia ?? null)],
      ["Distância em alta velocidade (m)", fmt(g?.hsr ?? null)],
      ["Sprints", fmt(g?.sprints ?? null, 0)],
      ["Velocidade máxima (km/h)", fmt(g?.maxima ?? null)],
    ]);
  }
  if (permite(u.perfil, "sau.saude", "bem_estar")) {
    const b = await one(
      "SELECT count(*)::int registros,avg(horas_sono)::float sono,avg(recuperacao)::float recuperacao,avg(pse)::float pse FROM fis_bem_estar WHERE atleta_id=$1 AND data" +
        periodo,
      args,
    );
    sec("Bem-estar e esforço", [
      ["Respostas", String(b?.registros ?? 0)],
      ["Sono médio (h)", fmt(b?.sono ?? null)],
      ["Recuperação média", fmt(b?.recuperacao ?? null)],
      ["PSE média", fmt(b?.pse ?? null)],
    ]);
  }
  if (permite(u.perfil, "sau.saude", "disponibilidade")) {
    const d = await one<{ situacao: Situacao; dia: string }>(
      "SELECT situacao,to_char(registrado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY') dia FROM sau_disponibilidade_historico WHERE atleta_id=$1 AND registrado_em < (($2::date+interval '1 month') AT TIME ZONE 'America/Sao_Paulo') ORDER BY registrado_em DESC,id DESC LIMIT 1",
      args,
    );
    sec("Disponibilidade esportiva", [
      [
        "Último registro até o fim da competência",
        d ? SITUACOES[d.situacao] + " · " + d.dia : "Sem avaliação registrada",
      ],
    ]);
  }
  if (permite(u.perfil, "sau.saude", "clinico")) {
    const casos = await query(
      "SELECT status,diagnostico,data_entrada::text dia FROM dm_cases WHERE atleta_id=$1 AND data_entrada" +
        periodo +
        " ORDER BY data_entrada DESC",
      args,
    );
    sec(
      "Atendimentos do DM",
      casos.map((c) => [
        data(c.dia),
        [c.status, c.diagnostico].filter(Boolean).join(" · "),
      ]),
    );
  }
  if (permite(u.perfil, "nut.nutricao", "individual")) {
    const planos = await query(
      "SELECT objetivo,inicio::text dia FROM nut_planos WHERE atleta_id=$1 AND inicio<($2::date+interval '1 month') AND (fim IS NULL OR fim>=$2::date) ORDER BY inicio DESC",
      args,
    );
    sec(
      "Planos de nutrição",
      planos.map((p) => [data(p.dia), p.objetivo]),
    );
    const ds = await query(
      "SELECT i.descricao,i.unidade,d.quantidade,(d.entregue_em AT TIME ZONE 'America/Sao_Paulo')::date::text dia FROM nut_dispensacoes d JOIN est_itens i ON i.id=d.item_id WHERE d.atleta_id=$1 AND d.status='entregue' AND (d.entregue_em AT TIME ZONE 'America/Sao_Paulo')::date" +
        periodo +
        " ORDER BY d.entregue_em DESC",
      args,
    );
    sec(
      "Suplementação entregue",
      ds.map((d) => [
        data(d.dia) + " · " + d.descricao,
        fmt(Number(d.quantidade), 3) + " " + d.unidade,
      ]),
    );
  }
  if (
    ["admin", "presidencia", "administrativo", "alojamento"].includes(u.perfil)
  ) {
    const rs = await query(
      "SELECT i.nome unidade,q.nome quarto,o.inicio::text entrada,o.saida::text fim FROM rh_ocupacoes o JOIN rh_quartos q ON q.id=o.quarto JOIN pat_imoveis i ON i.id=q.imovel WHERE o.pessoa=$1 AND i.entidade_id=ANY($3) AND daterange(o.inicio,o.saida) && daterange($2::date,($2::date+interval '1 month')::date) ORDER BY o.inicio",
      [a.parceiro_id, inicio, ents],
    );
    sec(
      "Alojamento no mês",
      !a.parceiro_id
        ? [["Cadastro de pessoa", "Vínculo pendente"]]
        : rs.map((r) => [
            r.unidade + " · " + r.quarto,
            data(r.entrada) + " a " + (r.fim ? data(r.fim) : "em aberto"),
          ]),
    );
  }
  if (permite(u.perfil, "est.estoque", "ver")) {
    const rs = await query(
      "SELECT e.data_entrega::text dia,i.descricao,ei.quantidade,ei.uso FROM est_kit_entregas e JOIN est_kit_entrega_itens ei ON ei.entrega_id=e.id JOIN est_itens i ON i.id=ei.item_id WHERE e.atleta_id=$1 AND e.data_entrega" +
        periodo +
        " ORDER BY e.data_entrega",
      args,
    );
    sec(
      "Kits e materiais entregues",
      rs.map((r) => [
        data(r.dia) + " · " + r.descricao,
        fmt(Number(r.quantidade), 3) + " · " + r.uso,
      ]),
    );
  }
  const graficos: {
    titulo: string;
    unidade: string;
    pontos: { rotulo: string; valor: number }[];
  }[] = [];
  if (esportivo && jogos.some((j) => j.minutos !== null))
    graficos.push({
      titulo: "Minutos por partida",
      unidade: "min",
      pontos: jogos
        .filter((j) => j.minutos !== null)
        .map((j) => ({
          rotulo: data(j.dia) + " · " + j.adversario,
          valor: j.minutos!,
        })),
    });
  if (permite(u.perfil, "sau.saude", "fisiologia")) {
    const pontos = await query<{ rotulo: string; valor: number }>(
      "SELECT to_char(s.data,'DD/MM') rotulo,sum(g.distancia)::float valor FROM fis_gps g JOIN fis_sessoes s ON s.id=g.sessao_id WHERE g.atleta_id=$1 AND g.bloco='' AND s.data" +
        periodo +
        " AND s.equipe_id=ANY($3) GROUP BY s.data ORDER BY s.data",
      [...args, eq],
    );
    if (pontos.length)
      graficos.push({
        titulo: "Distância de GPS por dia",
        unidade: "m",
        pontos,
      });
  }
  if (fin) {
    const pontos = await query<{ rotulo: string; valor: number }>(
      "SELECT to_char(m.competencia,'MM/YYYY') rotulo,i.remuneracao::float valor FROM folha_itens i JOIN folha_meses m ON m.id=i.mes_id WHERE i.atleta_id=$1 AND NOT i.fora_do_total AND i.remuneracao IS NOT NULL AND m.competencia BETWEEN ($2::date-interval '5 months') AND $2::date ORDER BY m.competencia",
      args,
    );
    if (pontos.length)
      graficos.push({
        titulo: "Remuneração nas últimas seis competências",
        unidade: "R$",
        pontos,
      });
  }
  return { a, jogos, secoes, mes, graficos };
}
export async function linhasParaVincular(u: Usuario, id: number, mes: string) {
  if (
    !permite(u.perfil, "fin.titulos", "alterar") ||
    !competencia(mes) ||
    !(await diretorio(u, "", id)).length
  )
    return [];
  return query<{ id: string; nome: string; atual: boolean }>(
    "SELECT i.id,coalesce(i.nome,'Linha '||i.linha) nome,i.atleta_id IS NOT NULL atual FROM folha_itens i JOIN folha_meses m ON m.id=i.mes_id WHERE i.grupo='Elenco' AND NOT i.fora_do_total AND (i.atleta_id IS NULL OR i.atleta_id=$1) AND m.competencia=$2 ORDER BY nome",
    [id, mes + "-01"],
  );
}
export async function atualizarPerfil(
  u: Usuario,
  id: number,
  mes: string,
  f: FormData,
) {
  if (!competencia(mes) || !(await diretorio(u, "", id)).length)
    throw new ErroRotina("Atleta fora do seu acesso.");
  if (f.get("acao") === "folha") {
    if (!permite(u.perfil, "fin.titulos", "alterar"))
      throw new ErroRotina(
        "Apenas o responsável pela folha vincula a remuneração.",
      );
    const linha = z.uuid().parse(f.get("linha")),
      desvincular = f.get("remover") === "on";
    await transaction(async (c) => {
      await c.query("SELECT id FROM squad WHERE id=$1 FOR UPDATE", [id]);
      const r = await c.query(
        `UPDATE folha_itens i SET atleta_id=$4 FROM folha_meses m WHERE i.mes_id=m.id AND m.competencia=$2 AND i.id=$3 AND i.grupo='Elenco' AND NOT i.fora_do_total AND (i.atleta_id=$1 OR (i.atleta_id IS NULL AND $4::int IS NOT NULL)) RETURNING i.id`,
        [id, mes + "-01", linha, desvincular ? null : id],
      );
      if (!r.rowCount)
        throw new ErroRotina(
          "Vínculo indisponível. Confira a competência e o atleta.",
        );
      await auditar(
        c,
        u,
        desvincular ? "folha.desvincular_atleta" : "folha.vincular_atleta",
        id + "/" + linha,
      );
    });
  } else if (f.get("acao") === "jogo") {
    if (!podeFut(u, "programar"))
      throw new ErroRotina("Sem acesso para registrar a participação.");
    const jogo = z.uuid().parse(f.get("jogo")),
      eq = await equipes(u);
    const sit = z
      .enum(["Titular", "Entrou", "Banco", "Fora da relação"])
      .parse(f.get("situacao"));
    const numero = (k: string, max: number) =>
      z.coerce
        .number()
        .int()
        .min(0)
        .max(max)
        .parse(z.string().min(1).parse(f.get(k)));
    const minutos = numero("minutos", 180),
      gols = numero("gols", 99),
      assistencias = numero("assistencias", 99),
      versao = numero("versao", 2147483646);
    if (
      ["Banco", "Fora da relação"].includes(sit) &&
      (minutos || gols || assistencias)
    )
      throw new ErroRotina(
        "Sem entrada em campo, os minutos, gols e assistências devem ser zero.",
      );
    await transaction(async (c) => {
      if (
        !(
          await c.query(
            "SELECT j.id " + jogosSql + " AND j.id=$4 FOR SHARE OF j",
            [id, mes + "-01", eq, jogo],
          )
        ).rowCount
      )
        throw new ErroRotina("Partida fora do período ou da equipe do atleta.");
      const args = [jogo, id, sit, minutos, gols, assistencias, u.id];
      const r =
        versao === 0
          ? await c.query(
              "INSERT INTO fut_participacoes(jogo_id,atleta_id,situacao,minutos,gols,assistencias,registrado_por) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
              args,
            )
          : await c.query(
              "UPDATE fut_participacoes SET situacao=$3,minutos=$4,gols=$5,assistencias=$6,registrado_por=$7,versao=versao+1,atualizado_em=now() WHERE jogo_id=$1 AND atleta_id=$2 AND versao=$8",
              [...args, versao],
            );
      if (!r.rowCount)
        throw new ErroRotina(
          "Registro atualizado por outra pessoa. Reabra a ficha.",
        );
      await auditar(c, u, "futebol.participacao", id + "/" + jogo);
    });
  } else throw new ErroRotina("Operação inválida.");
}
