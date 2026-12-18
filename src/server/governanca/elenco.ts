import { passo as p, opcoes, type Modelo, type Contexto } from "./motor";
import { cent, hoje, exigir } from "./base";
import { randomUUID } from "node:crypto";
const pre = "presidencia",
  exe = "executivo",
  fin = "financeiro",
  leitura = "presidencia,financeiro";
Object.assign(opcoes, {
  orcamento:
    "SELECT o.id,c.nome||' · '||o.competencia::text||' · R$ '||o.valor nome FROM fin_orcamento o JOIN centros_custo c ON c.id=o.centro_custo_id WHERE o.entidade_id=$1",
  montagem:
    "SELECT id,nome FROM fut_montagens WHERE entidade_id=$1 AND NOT arquivado",
  vaga: "SELECT v.id,m.nome||' · '||v.posicao||' '||v.papel||' '||v.ordem nome FROM fut_montagem_vagas v JOIN fut_montagens m ON m.id=v.montagem_id WHERE m.entidade_id=$1 AND NOT m.arquivado",
  envelope:
    "SELECT f.id,g.dados->>'objeto' nome FROM fut_envelopes f JOIN gov_processos g ON g.id=f.id WHERE g.entidade=$1",
  contrato:
    "SELECT id,numero nome FROM jur_contratos WHERE entidade_id=$1 AND status IN ('assinado','vigente')",
  atleta:
    "SELECT DISTINCT s.id::text id,s.nome||' · #'||s.id::text nome FROM squad s JOIN fut_vinculos v ON s.id=v.atleta_id JOIN fut_equipes q ON q.id=v.equipe_id WHERE s.ativo AND q.entidade_id=$1",
});
export const cenario: Modelo = {
  nome: "Cenários de elenco",
  grupo: 10,
  leitura: "presidencia,executivo",
  rota: "/futebol/montagem",
  texto:
    "Simulações sem efeito financeiro. Edite as vagas na montagem e registre as propostas separadamente.",
  passos: [
    p(
      "",
      "planejado",
      "Criar cenário",
      exe,
      "objeto:Nome|temporada:Temporada:number|competicao:Competição|fase:Fase|formacao:Formação|meses:Duração em meses:number|origem:Copiar montagem:montagem:?",
    ),
    p(
      "planejado,dimensionado",
      "dimensionado",
      "Planejar posição",
      exe,
      "posicao:Posição:=GOL,LD,ZD,ZE,LE,VOL1,VOL2,ED,MEI,EE,CA|minimo:Mínimo:number|ideal:Ideal:number|maximo:Máximo:number",
    ),
  ],
  async validar({ c, d, u, e, acao }) {
    if (acao === "planejado") {
      d.montagem = (
        await c.query(
          "INSERT INTO fut_montagens(nome,temporada,meses,entidade_id,competicao,fase,formacao_planejada,anterior,criado_por,chave_envio) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
          [
            d.objeto,
            d.temporada,
            d.meses,
            e,
            d.competicao,
            d.fase,
            d.formacao,
            d.origem || null,
            u.id,
            randomUUID(),
          ],
        )
      ).rows[0].id;
      if (d.origem)
        await c.query(
          "INSERT INTO fut_montagem_vagas(montagem_id,posicao,papel,ordem,salario,moradia,comissao,observacao) SELECT $1,posicao,papel,ordem,salario,moradia,comissao,observacao FROM fut_montagem_vagas WHERE montagem_id=$2",
          [d.montagem, d.origem],
        );
    } else {
      exigir(
        [d.minimo, d.ideal, d.maximo].every((n) => Number.isInteger(+n)) &&
          +d.minimo <= +d.ideal &&
          +d.ideal <= +d.maximo &&
          +d.maximo <= 9,
        "Confira os limites por posição.",
      );
      const vagas = (
        await c.query(
          "SELECT count(*) n FROM fut_montagem_vagas WHERE montagem_id=$1 AND posicao=$2",
          [d.montagem, d.posicao],
        )
      ).rows[0].n;
      d[d.posicao] =
        d.minimo +
        " / " +
        d.ideal +
        " / " +
        d.maximo +
        " · faltam " +
        Math.max(0, +d.ideal - vagas);
    }
  },
};
export const envelope: Modelo = {
  nome: "Limites do elenco",
  grupo: 10,
  leitura,
  texto:
    "Vincule o limite a um orçamento aprovado e à rubrica do mesmo centro e natureza.",
  passos: [
    p(
      "",
      "proposto",
      "Propor limite",
      fin,
      "objeto:Referência|orcamento:Orçamento:orcamento|rubrica:Fonte e rubrica:rubrica|limite:Teto:number|alerta:Alerta percentual:number|reforco:Reforço percentual:number|inicio:Início:date|fim:Fim:date|motivo:Justificativa|ato:Ato aprovado:file",
    ),
    p("proposto", "vigente", "Validar limite", pre, "parecer:Parecer", true),
  ],
  async validar({ c, d, acao, id }) {
    if (acao === "vigente") {
      const r = (
        await c.query(
          `SELECT o.valor,r.valor_original FROM fin_orcamento o JOIN fin_rubricas r ON r.id=$2 AND r.centro_id=o.centro_custo_id AND r.natureza_id=o.natureza_id WHERE o.id=$1 AND $3::date>=r.inicio AND $4::date<=r.fim FOR UPDATE OF o,r`,
          [d.orcamento, d.rubrica, d.inicio, d.fim],
        )
      ).rows[0];
      const s = (
        await c.query(
          "SELECT coalesce(sum(limite) FILTER(WHERE orcamento=$1),0) o,coalesce(sum(limite) FILTER(WHERE rubrica=$2),0) r FROM fut_envelopes",
          [d.orcamento, d.rubrica],
        )
      ).rows[0];
      exigir(
        r &&
          cent(d.limite) + cent(s.o) <= cent(r.valor) &&
          cent(d.limite) + cent(s.r) <= cent(r.valor_original),
        "Limite excede rubrica ou orçamento compatível.",
      );
      await c.query(
        "INSERT INTO fut_envelopes VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          id,
          d.orcamento,
          d.rubrica,
          d.limite,
          d.alerta,
          d.reforco,
          d.inicio,
          d.fim,
        ],
      );
    }
  },
};
export async function reservar(
  c: Contexto["c"],
  id: string,
  d: Record<string, string>,
  reforco: boolean,
) {
  const f = (
    await c.query(
      "SELECT * FROM fut_envelopes WHERE id=$1 AND $2::date BETWEEN inicio AND fim FOR UPDATE",
      [d.envelope, hoje()],
    )
  ).rows[0];
  exigir(f && d.expira >= hoje(), "Limite ou proposta fora da vigência.");
  const expiradas = (
    await c.query(
      "UPDATE fut_reservas SET cancelada=now() WHERE envelope=$1 AND contrato IS NULL AND cancelada IS NULL AND expira<$2 RETURNING id",
      [f.id, hoje()],
    )
  ).rows;
  for (const v of expiradas) {
    const r = (
      await c.query(
        "UPDATE gov_processos SET estado='expirada',versao=versao+1,atualizado=now() WHERE id=$1 RETURNING entidade,versao,autor",
        [v.id],
      )
    ).rows[0];
    await c.query(
      "INSERT INTO gov_eventos(entidade,area,alvo,acao,autor,dados) SELECT $1,'proposta',$2,'Expiração automática',autor,$3 FROM gov_processos WHERE id=$4",
      [r.entidade, v.id, { versao: r.versao }, id],
    );
  }
  const total =
    cent(
      (
        await c.query(
          "SELECT coalesce(sum(valor),0) n FROM fut_reservas WHERE envelope=$1 AND cancelada IS NULL",
          [f.id],
        )
      ).rows[0].n,
    ) + cent(d.total);
  exigir(total <= cent(f.limite), "Teto insuficiente.");
  const perc = (total * 100) / cent(f.limite);
  exigir(
    perc < +f.reforco || reforco,
    "Exige aprovação reforçada pelo Financeiro.",
  );
  d.utilizacao = perc.toFixed(2) + "%" + (perc >= +f.alerta ? " · alerta" : "");
  await c.query(
    "INSERT INTO fut_reservas(id,envelope,vaga,atleta,valor,expira) VALUES($1,$2,$3,$4,$5,$6)",
    [id, f.id, d.vaga, d.atleta, d.total, d.expira],
  );
}
export const proposta: Modelo = {
  nome: "Propostas e reservas",
  grupo: 10,
  leitura,
  privado: true,
  rota: "/futebol/montagem",
  texto:
    "O executivo acompanha as próprias propostas. Só uma reserva aprovada consome limite. A conversão em contrato mantém o mesmo comprometimento.",
  passos: [
    p(
      "",
      "negociação",
      "Propor atleta",
      exe,
      "objeto:Perfil pretendido|vaga:Vaga:vaga|atleta:Atleta confirmado:atleta|envelope:Limite:envelope|mensal:Mensal:number|beneficios:Benefícios mensais:number|unico:Custo único:number|inicio:Início:date|fim:Fim:date|meses:Meses equivalentes com pro rata validado:number|expira:Validade da proposta:date|criterio:Critério pro rata|motivo:Justificativa técnica, alternativas e risco:area",
    ),
    p(
      "negociação",
      "reforçada",
      "Reforçar análise",
      fin,
      "parecer:Fundamentação",
      true,
    ),
    p(
      "negociação,reforçada",
      "reservada",
      "Reservar orçamento",
      pre,
      "parecer:Decisão",
      true,
    ),
    p(
      "reservada",
      "contratada",
      "Converter reserva",
      pre,
      "contrato:Contrato assinado:contrato",
      true,
    ),
    p(
      "negociação,reforçada,reservada",
      "cancelada",
      "Liberar proposta ou reserva",
      pre,
      "parecer:Cancelamento ou expiração",
    ),
  ],
  async validar({ c, id, d, acao, estado }) {
    if (acao === "negociação") {
      exigir(
        d.inicio <= d.fim && +d.meses > 0 && d.expira >= hoje(),
        "Confira a duração e a vigência.",
      );
      d.total = (
        (Math.round((cent(d.mensal) + cent(d.beneficios)) * +d.meses) +
          cent(d.unico)) /
        100
      ).toFixed(2);
    }
    if (acao === "reservada") await reservar(c, id, d, estado === "reforçada");
    if (acao === "cancelada")
      await c.query(
        "UPDATE fut_reservas SET cancelada=now() WHERE id=$1 AND contrato IS NULL",
        [id],
      );
    if (acao === "contratada")
      exigir(
        (
          await c.query(
            "UPDATE fut_reservas r SET contrato=$2 WHERE r.id=$1 AND cancelada IS NULL AND expira>=$3 AND EXISTS(SELECT 1 FROM jur_partes j JOIN squad s ON s.parceiro_id=j.parceiro_id JOIN jur_contratos k ON k.id=j.contrato_id WHERE s.id=r.atleta AND k.id=$2 AND k.valor_total<=r.valor)",
            [id, d.contrato, hoje()],
          )
        ).rowCount,
        "Contrato sem correspondência ou reserva expirada.",
      );
  },
};
