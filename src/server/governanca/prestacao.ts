import { passo as p, opcoes, type Modelo, type Contexto } from "./motor";
import { exigir, hoje, sha } from "./base";
const fin = "financeiro",
  pre = "presidencia",
  jur = "juridico",
  leitura = "financeiro,presidencia,juridico,admin";
opcoes.instrumento =
  "SELECT f.id,f.nome||' · '||i.numero nome FROM fin_fontes f JOIN fin_instrumentos i ON i.fonte_id=f.id WHERE f.entidade_id=$1";
opcoes.parcelaFonte =
  "SELECT d.id,f.nome||' · '||d.referencia nome FROM fin_desembolsos d JOIN fin_fontes f ON f.id=d.fonte_id WHERE f.entidade_id=$1";
export function situacaoCertidao(d: Record<string, string>, dia = hoje()) {
  if (!d.resposta || ["indisponível", "pendente"].includes(d.resposta))
    return d.resposta || "pendente";
  if (d.validade < dia) return "vencida";
  if (d.proxima <= dia) return "revalidação";
  return d.resposta;
}
export const regularidade: Modelo = {
  nome: "Regularidade fiscal",
  grupo: 9,
  leitura,
  texto:
    "Consulte o órgão pelo canal oficial autorizado. A falha de consulta mantém a pendência. Não registre credenciais.",
  passos: [
    p(
      "",
      "pendente",
      "Configurar certidão",
      jur,
      "objeto:Tipo de certidão|fonte:Instrumento:instrumento|orgao:Órgão emissor|url:Endereço oficial:url|responsavel:Responsável:usuario|prazo:Próxima verificação:date|periodicidade:Periodicidade em dias:number|criterio:Critério aprovado|efeito:Efeito de pendência:=alertar,bloquear parcela",
    ),
    p(
      "pendente,consultada,indisponível",
      "consultada",
      "Registrar consulta",
      fin,
      "emissao:Emissão:date|consulta:Consulta:date|validade:Validade:date|codigo:Autenticidade|resposta:Resultado:=regular,positiva com efeitos de negativa,irregular,pendente|original:Certidão original:file",
    ),
    p(
      "pendente,consultada,indisponível",
      "indisponível",
      "Registrar indisponibilidade",
      fin,
      "parecer:Falha e tarefa manual|prazo:Nova tentativa:date",
    ),
  ],
  async validar({ d, acao }) {
    exigir(
      d.url.startsWith("https://") &&
        Number.isInteger(+d.periodicidade) &&
        +d.periodicidade > 0 &&
        +d.periodicidade <= 3650,
      "Confira endereço oficial e intervalo.",
    );
    if (acao === "consultada") {
      exigir(
        d.emissao <= d.consulta &&
          d.consulta <= hoje() &&
          d.validade >= d.emissao,
        "Datas da certidão incompatíveis.",
      );
      d.proxima = new Date(Date.parse(d.consulta) + 86400000 * +d.periodicidade)
        .toISOString()
        .slice(0, 10);
    } else {
      d.resposta = acao;
      d.proxima = d.prazo;
    }
  },
};
const evidencia = "parecer:Observações|ato:Evidência:file",
  protocolo = "protocolo:Protocolo|data:Data efetiva:date|" + evidencia;
async function verificar(x: Contexto) {
  const { c, e, d } = x;
  const cert = (
    await c.query(
      "SELECT id,dados FROM gov_processos WHERE entidade=$1 AND tipo='regularidade' AND dados->>'fonte'=$2",
      [e, d.fonte],
    )
  ).rows;
  const faltam = cert.filter(
    (r) =>
      !["regular", "positiva com efeitos de negativa"].includes(
        situacaoCertidao(r.dados),
      ),
  );
  d.pendencias =
    faltam
      .map((r) => r.dados.objeto + " · " + situacaoCertidao(r.dados))
      .join(", ") || "Nenhuma entre as configuradas";
  return faltam.filter((r) => r.dados.efeito === "bloquear parcela");
}
export const prestacao: Modelo = {
  nome: "Termos de fomento e prestações",
  grupo: 9,
  leitura,
  rota: "/financeiro/fontes",
  texto:
    "Acompanhe as parcelas pelo instrumento. Pagamento, rendimentos, restituição e conciliação vêm do Financeiro. Revise legislação, guarda e transparência com o Jurídico.",
  passos: [
    p(
      "",
      "rascunho",
      "Abrir prestação",
      fin,
      "objeto:Referência|fonte:Instrumento:instrumento|parcela:Parcela:parcelaFonte|responsavel:Responsável:usuario|termo:Termo e plano aprovados:file|metas:Metas, declarações e aditivos:file|condicao:Diligência impede próxima parcela:=sim,não|regra:Cláusula aplicável|de:Primeiro dia da prestação:date|ate:Último dia da prestação:date|previa:Próxima parcela exige aprovação externa anterior:=sim,não",
    ),
    p(
      "rascunho",
      "rascunho",
      "Revisar período e cláusula",
      fin,
      "de:Primeiro dia:date|ate:Último dia:date|previa:Exige aprovação prévia:=sim,não|regra:Cláusula aplicável|retificacao:Justificativa da revisão",
    ),
    p("rascunho", "em conferência", "Montar demonstrativo", fin, evidencia),
    p(
      "em conferência,aprovado internamente",
      "rascunho",
      "Reabrir conferência",
      fin,
      evidencia,
    ),
    p(
      "em conferência",
      "aprovado internamente",
      "Aprovar internamente",
      pre,
      evidencia,
      true,
    ),
    p(
      "aprovado internamente,saneamento",
      "protocolado",
      "Registrar protocolo externo",
      fin,
      protocolo,
    ),
    p("protocolado", "em análise", "Registrar análise", fin, evidencia),
    p(
      "em análise",
      "diligência",
      "Registrar diligência",
      fin,
      "prazo:Data limite:date|" + evidencia,
    ),
    p("diligência", "saneamento", "Anexar resposta", fin, evidencia),
    ...["aprovado", "rejeitado"].map((a) =>
      p("em análise", a, "Registrar resultado " + a, fin, protocolo),
    ),
    p(
      "aprovado,rejeitado",
      "encerrado",
      "Encerrar relatório",
      pre,
      "destinacao:Restituição ou destinação autorizada|" + evidencia,
      true,
    ),
  ],
  async validar(x) {
    const { c, d, acao: a } = x;
    exigir(
      (
        await c.query(
          "SELECT 1 FROM fin_desembolsos WHERE id=$1 AND fonte_id=$2",
          [d.parcela, d.fonte],
        )
      ).rowCount,
      "Parcela de outro termo.",
    );
    exigir(!d.data || d.data <= hoje(), "Protocolo futuro.");
    if (!x.estado || x.novo.retificacao) {
      exigir(d.de <= d.ate, "Período invertido.");
      await c.query("SELECT id FROM fin_fontes WHERE id=$1 FOR UPDATE", [
        d.fonte,
      ]);
      const sobreposicao = await c.query(
        `SELECT 1 FROM gov_processos WHERE entidade=$1 AND tipo='prestacao' AND id<>$2 AND dados->>'fonte'=$3 AND
       (dados->>'parcela'=$4::uuid::text OR (dados->>'de'<=$6 AND dados->>'ate'>=$5 AND
       (SELECT a.rubrica_id IS NULL OR b.rubrica_id IS NULL OR a.rubrica_id=b.rubrica_id FROM fin_desembolsos a,fin_desembolsos b WHERE a.id=(dados->>'parcela')::uuid AND b.id=$4::uuid)))`,
        [x.e, x.id, d.fonte, d.parcela, d.de, d.ate],
      );
      exigir(
        !sobreposicao.rowCount,
        "Parcela já usada ou intervalo sobreposto para a mesma rubrica. Revise o período.",
      );
    }
    if (a === "aprovado" || a === "rejeitado") d.resultadoExterno = a;
    await verificar(x);
    // Depois do protocolo, a evidência é a versão apresentada, mesmo se o caixa mudar.
    if (
      [
        "protocolado",
        "em análise",
        "diligência",
        "saneamento",
        "aprovado",
        "rejeitado",
      ].includes(x.estado)
    )
      return;
    if (!d.de && a === "rascunho") return;
    exigir(
      d.de && d.ate,
      "Prestação anterior à divisão por período. Regularize as datas antes de prosseguir.",
    );
    const linhas = (
      await c.query(
        `SELECT m.rubrica,m.tipo,m.dia::text,m.valor,m.lancamento_id,x.id extrato,b.id baixa,a.id autorizacao,a.prova,t.id titulo,t.origem_tipo,t.origem_id FROM fin_movimento_fonte m LEFT JOIN fin_extrato_linhas x ON x.lancamento_id=m.lancamento_id AND x.situacao='conciliado' LEFT JOIN fin_baixas b ON b.lancamento_id=m.lancamento_id LEFT JOIN fin_autorizacoes a ON a.baixa=b.id LEFT JOIN fin_parcelas p ON p.id=b.parcela_id LEFT JOIN fin_titulos t ON t.id=p.titulo_id JOIN fin_desembolsos ds ON ds.id=$2 AND ds.fonte_id=m.fonte_id WHERE m.fonte_id=$1
        AND m.dia BETWEEN $3::date AND $4::date AND (ds.rubrica_id IS NULL OR m.rubrica=ds.rubrica_id)
        ORDER BY m.dia,m.lancamento_id,m.rubrica,m.tipo,m.valor`,
        [d.fonte, d.parcela, d.de, d.ate],
      )
    ).rows;
    const diff = linhas.filter(
      (l) => !l.extrato || (l.tipo === "despesa" && !l.prova),
    );
    d.totalEntradas = (
      linhas.reduce(
        (n, l) =>
          n +
          (["liberacao", "rendimento"].includes(l.tipo)
            ? Math.round(Number(l.valor) * 100)
            : 0),
        0,
      ) / 100
    ).toFixed(2);
    d.totalSaidas = (
      linhas.reduce(
        (n, l) =>
          n +
          (!["liberacao", "rendimento"].includes(l.tipo)
            ? Math.round(Number(l.valor) * 100)
            : 0),
        0,
      ) / 100
    ).toFixed(2);
    d.inconsistencias = String(diff.length);
    if (a === "aprovado internamente" || a === "protocolado") {
      exigir(
        d.hash === sha(JSON.stringify(linhas)),
        "Movimentação ou conciliação alterada. Reabra a conferência antes de prosseguir.",
      );
    }
    d.indice = JSON.stringify(linhas);
    d.hash = sha(d.indice);
    if (["encerrado", "aprovado internamente"].includes(a))
      exigir(
        !diff.length,
        "Há movimentos sem conciliação ou prova de pagamento.",
      );
  },
};
opcoes.prestacao =
  "SELECT id,dados->>'objeto' nome FROM gov_processos WHERE tipo='prestacao' AND entidade=$1";
export function podeProsseguir(
  estado: string,
  previa: string | undefined,
  resultado: string | undefined,
) {
  if (
    ["rascunho", "em conferência", "rejeitado", "saneamento"].includes(
      estado,
    ) ||
    resultado === "rejeitado"
  )
    return false;
  return (
    previa === "não" ||
    estado === "aprovado" ||
    (estado === "encerrado" && resultado === "aprovado")
  );
}
export const parcela: Modelo = {
  nome: "Solicitar próximo desembolso",
  grupo: 9,
  leitura,
  texto:
    "Minuta interna para conferência. Nenhuma assinatura, protocolo ou recebimento automático.",
  passos: [
    p(
      "",
      "minuta",
      "Preparar minuta",
      fin,
      "prestacao:Prestação:prestacao|parcela:Próxima parcela:parcelaFonte|responsavel:Responsável:usuario|documentos:Lista de documentos:area",
    ),
  ],
  async validar(x) {
    const { c, d } = x,
      r = (
        await c.query("SELECT * FROM gov_processos WHERE id=$1 FOR SHARE", [
          d.prestacao,
        ])
      ).rows[0];
    exigir(
      r.estado !== "diligência" || r.dados.condicao !== "sim",
      "A cláusula do termo exige saneamento.",
    );
    exigir(
      !["rascunho", "em conferência", "rejeitado", "saneamento"].includes(
        r.estado,
      ) && r.dados.resultadoExterno !== "rejeitado",
      "Regularize a prestação anterior.",
    );
    exigir(
      r.entidade === x.e && r.tipo === "prestacao",
      "Prestação de outra entidade.",
    );
    exigir(
      podeProsseguir(r.estado, r.dados.previa, r.dados.resultadoExterno),
      "Confirme a aprovação externa da prestação anterior conforme a cláusula.",
    );
    d.fonte = r.dados.fonte;
    const par = (
      await c.query(
        "SELECT * FROM fin_desembolsos WHERE id=$1 AND fonte_id=$2 AND id<>$3 AND previsto_em>=(SELECT previsto_em FROM fin_desembolsos WHERE id=$3) AND NOT EXISTS (SELECT FROM fin_desembolsos inter WHERE inter.fonte_id=$2 AND inter.previsto_em>(SELECT previsto_em FROM fin_desembolsos WHERE id=$3) AND inter.previsto_em<fin_desembolsos.previsto_em)",
        [d.parcela, d.fonte, r.dados.parcela],
      )
    ).rows[0];
    exigir(par, "Confira a próxima parcela.");
    exigir(
      !(await verificar(x)).length,
      "Certidão obrigatória pendente conforme instrumento.",
    );
    d.objeto =
      "Solicitamos a liberação da parcela " +
      par.referencia +
      " conforme plano aprovado. Documentos relacionados — " +
      d.documentos;
  },
};
