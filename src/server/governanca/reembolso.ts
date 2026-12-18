import { normalizarDocumento as identidadeFiscal } from "@/lib/estoque/regras";
import { randomUUID } from "node:crypto";
import { passo as p, designado, type Modelo } from "./motor";
import { cent, exigir, hoje } from "./base";
import {
  NovoTitulo,
  inserirTitulo,
  gravacaoLiberada,
} from "../finance/titulos";
import { RateioForm, classificarNaTransacao } from "../finance/fontes";
import { destinoAtual } from "../finance/tesouraria";
import { documentoValido } from "@/lib/fornecedores";
import { normalizarDocumento } from "@/lib/documentos-fiscais";
const pres = "presidencia",
  fin = "financeiro",
  leitura = "presidencia,financeiro",
  motivo =
    "parecer:Fundamentação e conferência da urgência e compatibilidade:area";
export function prazo(data: string, dia: string, justificativa?: string) {
  const dias = (Date.parse(dia) - Date.parse(data)) / 86400000;
  exigir(
    dias >= 0 && (dias <= 10 || (justificativa?.trim().length || 0) >= 12),
    "Data futura ou atraso superior a dez dias sem justificativa excepcional.",
  );
}
export const reembolso: Modelo = {
  nome: "Reembolso excepcional",
  grupo: 8,
  leitura,
  privado: true,
  texto:
    "Somente gasto urgente do clube custeado pelo solicitante PF. Adiantamento, despesa pessoal, multa, compra regular ou valor já pago não são reembolsáveis. Prazo de dez dias corridos. Arquivo mínimo de cinco anos.",
  passos: [
    p(
      "",
      "solicitado",
      "Solicitar reembolso",
      "presidencia,executivo,administrativo,financeiro",
      "objeto:Objeto|data:Data da despesa:date|local:Local|valor:Valor pago:number|finalidade:Finalidade e atividade|urgencia:Urgência e impossibilidade de pagamento direto:area|atraso:Justificativa se atrasado:area:?|rubrica:Fonte e rubrica:rubrica|emissor:Emissor:parceiro|especie:Tipo fiscal:=nfe,nfse,nfce|numero:Número|serie:Série:text:?|chave:Chave da NF-e ou NFC-e:text:?|municipio:Município|destinatario:Destinatário:=clube,diretor|excecao:Justificativa se em nome do diretor:area:?|nota:Documento fiscal:file|prova:Comprovante da despesa:file|relatorio:Relatório assinado:file|declaracao:Confirmação:=Despesa do clube paga por mim sem duplicação ou fracionamento",
    ),
    p(
      "solicitado",
      "presidência",
      "Aprovar limite",
      pres,
      "limite:Valor autorizado:number|" + motivo,
      true,
    ),
    p(
      "presidência",
      "tesouraria",
      "Confirmar o mesmo limite",
      fin,
      "confirmado:Valor aprovado pelo presidente:number|" + motivo,
      true,
    ),
    p(
      "solicitado,presidência",
      "negado",
      "Negar pedido",
      leitura,
      motivo,
      true,
    ),
    p(
      "tesouraria",
      "titulado",
      "Conferir e gerar título",
      fin,
      "vencimento:Vencimento:date|verificacao:Validação fiscal e de elegibilidade pelo plano de trabalho:area|conferido:Resultado:=Documentos válidos sem retenção pendente e beneficiário confirmado",
      true,
    ),
    p("tesouraria", "recusado", "Recusar na conferência", fin, motivo, true),
    p(
      "titulado",
      "arquivado",
      "Arquivar prestação",
      fin,
      "prestacao:Prestação de contas:file",
    ),
  ],
  async validar(x) {
    const { c, u, e, id, d, acao: a, autor } = x;
    if (a === "solicitado") {
      prazo(d.data, hoje(), d.atraso);
      exigir(
        cent(d.valor) > 0 && d.urgencia.length >= 12,
        "Indique valor e urgência.",
      );
      const des = await designado(x, "solicitante", +d.valor);
      const b = (
        await c.query(
          "SELECT * FROM parceiros WHERE id=$1 AND ativo AND tipo_pessoa='PF' FOR SHARE",
          [des.parceiro],
        )
      ).rows[0];
      exigir(
        b && documentoValido(normalizarDocumento(b.documento), true),
        "Solicitante sem CPF validado.",
      );
      d.beneficiario = b.id;
      d.pessoa = b.nome;
      if (d.destinatario === "diretor") {
        exigir(
          d.excecao?.length >= 10,
          "Justifique o documento em nome do diretor.",
        );
        await designado(x, "nota_diretor", +d.valor);
      }
      exigir(
        d.especie === "nfse" || /^\d{44}$/.test(d.chave || ""),
        "Informe a chave de acesso.",
      );
      const { numero: num, serie } = identidadeFiscal(
          d.numero,
          d.serie || null,
        ),
        mun = d.municipio.toUpperCase();
      const emit = (
        await c.query(
          "SELECT documento FROM parceiros WHERE id=$1 AND ativo FOR SHARE",
          [d.emissor],
        )
      ).rows[0]?.documento;
      exigir(
        emit && documentoValido(normalizarDocumento(emit), true),
        "Confira o documento do emissor.",
      );
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        [emit, num, serie, mun].join("/"),
      ]);
      exigir(
        /^[0-9A-Z-]{1,20}$/.test(num) && /^[0-9A-Z]{0,5}$/.test(serie),
        "Confira número e série.",
      );
      exigir(
        !(
          await c.query(
            "SELECT 1 FROM fin_documentos_fiscais f JOIN parceiros a ON a.id=f.fornecedor_id WHERE a.documento=$1 AND upper(numero)=$2 AND upper(serie)=$3 AND (upper(municipio)=$4 OR municipio='')",
            [emit, num, serie, mun],
          )
        ).rowCount,
        "Nota já utilizada.",
      );
      d.documento = (
        await c.query(
          "INSERT INTO fin_documentos_fiscais(entidade_id,fornecedor_id,tipo,numero,serie,chave_acesso,data_emissao,valor_total,municipio,criado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
          [
            e,
            d.emissor,
            d.especie,
            num,
            serie,
            d.chave || null,
            d.data,
            d.valor,
            mun,
            u.id,
          ],
        )
      ).rows[0].id;
      await c.query(
        "INSERT INTO fin_reembolsos(id,documento,beneficiario) VALUES($1,$2,$3)",
        [id, d.documento, b.id],
      );
    }
    if (a === "presidência" || (a === "negado" && u.perfil === pres)) {
      exigir(
        a === "negado" ||
          (cent(d.limite) > 0 && cent(d.limite) <= cent(d.valor)),
        "Limite acima do solicitado ou inválido.",
      );
      await designado(x, "presidente", +(d.limite || d.valor));
      d.presidente = u.id;
    }
    if (a === "tesouraria" || (a === "negado" && u.perfil === fin)) {
      exigir(
        a === "negado" ||
          (d.presidente &&
            d.presidente !== u.id &&
            cent(d.confirmado) === cent(d.limite)),
        "Os dois aprovadores devem concordar com o mesmo valor.",
      );
      await designado(x, "tesoureiro", +(d.limite || d.valor));
      d.tesoureiro = u.id;
    }
    if (a === "arquivado") {
      exigir(
        (
          await c.query(
            "SELECT 1 FROM fin_titulos WHERE id=$1 AND cancelado_em IS NULL FOR UPDATE",
            [d.titulo],
          )
        ).rowCount,
        "Confira o título.",
      );
      exigir(
        !(
          await c.query(
            "SELECT 1 FROM fin_parcelas p WHERE titulo_id=$1 AND valor<>(SELECT coalesce(sum(valor),0) FROM fin_baixas WHERE parcela_id=p.id AND estornada_em IS NULL)",
            [d.titulo],
          )
        ).rowCount,
        "Ainda há saldo do título.",
      );
      return;
    }
    const r = (
      await c.query(
        "SELECT r.* FROM fin_rubricas r JOIN fin_fontes f ON f.id=r.fonte_id WHERE r.id=$1 AND f.entidade_id=$2 AND f.status='ativa' AND $3::date BETWEEN r.inicio AND r.fim AND (beneficiario_id IS NULL OR beneficiario_id=$4) FOR SHARE OF r,f",
        [d.rubrica, e, d.data, d.beneficiario],
      )
    ).rows[0];
    if (["negado", "recusado"].includes(a)) return;
    exigir(
      r && r.tipos.includes("titulo"),
      "Rubrica incompatível com a despesa e o beneficiário.",
    );
    d.centro = r.centro_id;
    d.fonte = r.fonte_id;
    if (a !== "titulado") return;
    exigir(
      gravacaoLiberada() &&
        d.presidente &&
        d.tesoureiro &&
        ![d.presidente, d.tesoureiro].includes(u.id),
      "Exige gravação liberada e conferência financeira independente.",
    );
    const valor = +d.limite;
    for (const [f, pessoa] of [
      ["presidente", d.presidente],
      ["tesoureiro", d.tesoureiro],
      ["solicitante", autor],
    ]) {
      const ato = d["ato_" + f],
        des = await designado(x, f, valor, pessoa);
      exigir(
        des.id === ato &&
          (f !== "solicitante" || des.parceiro === d.beneficiario),
        "Designação alterada. Reinicie a análise.",
      );
    }
    const b = await destinoAtual(c, e, d.beneficiario);
    exigir(b.tipo_pessoa === "PF", "Apenas conta do solicitante PF.");
    const t = await inserirTitulo(
      c,
      u,
      NovoTitulo.parse({
        tipo: "pagar",
        parceiro_id: d.beneficiario,
        entidade_id: e,
        natureza_id: r.natureza_id,
        centro_custo_id: r.centro_id,
        descricao: ("Reembolso · " + d.objeto).slice(0, 290),
        documento: d.numero,
        competencia: d.data,
        valor_total: valor,
        origem_tipo: "reembolso",
        origem_id: id,
        parcelas: [{ vencimento: d.vencimento, valor }],
        chave_envio: randomUUID(),
      }),
    );
    await classificarNaTransacao(
      c,
      u,
      RateioForm.parse({
        programa: r.programa,
        gasto: r.gasto,
        origem: "titulo",
        id: t.id,
        linhas: [
          {
            fonte_id: r.fonte_id,
            rubrica_id: r.id,
            tipo: "despesa",
            valor,
            evidencia: "Reembolso " + id,
          },
        ],
      }),
      [e],
    );
    exigir(
      (
        await c.query(
          "UPDATE fin_documentos_fiscais SET estado='conferido',titulo_id=$2,titulo_situacao='gerado',conferido_por=$3,conferido_em=now() WHERE id=$1 AND estado='pendente' AND titulo_id IS NULL RETURNING id",
          [d.documento, t.id, u.id],
        )
      ).rowCount,
      "Documento indisponível.",
    );
    await c.query("UPDATE fin_reembolsos SET titulo=$2 WHERE id=$1", [
      id,
      t.id,
    ]);
    d.titulo = t.id;
  },
};
export const urgencia: Modelo = {
  nome: "Urgência operacional",
  grupo: 8,
  leitura: pres,
  texto:
    "Priorize o atendimento. O registro pode ser feito depois. Não inclua dados clínicos. Consulte a apólice e os canais de assistência do clube.",
  passos: [
    p(
      "",
      "aberto",
      "Registrar incidente",
      pres,
      "objeto:Incidente operacional|responsavel:Responsável:usuario|apolice:Apólice:text:?|sinistro:Sinistro ou protocolo:text:?|centro:Centro:centro:?|rubrica:Fonte possível:rubrica:?|valor:Valor conhecido:number:?",
    ),
    p(
      "aberto",
      "atendido",
      "Encaminhar regularização",
      pres,
      "atendimento:Providências sem dados clínicos|encaminhamento:Responsável pela regularização:usuario",
    ),
  ],
  async validar() {},
};
