import { passo as p, opcoes, type Modelo } from "./motor";
import { exigir, sha, hoje, type C } from "./base";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
const jur = "juridico",
  pre = "presidencia",
  leitura = "juridico,presidencia";
opcoes.modelo =
  "SELECT id,nome||' · v'||versao nome FROM jur_modelos WHERE ativo AND $1::uuid IS NOT NULL";
opcoes.minuta =
  "SELECT id,numero nome FROM jur_contratos WHERE entidade_id=$1 AND status='aprovado'";
opcoes.reserva =
  "SELECT r.id,g.dados->>'objeto' nome FROM fut_reservas r JOIN gov_processos g ON g.id=r.id WHERE g.entidade=$1 AND r.cancelada IS NULL";
export const biblioteca: Modelo = {
  nome: "Modelos homologados",
  grupo: 13,
  leitura,
  rota: "/juridico",
  texto:
    "Use cópias sem dados antigos. Confira timbre, partes, registro, valores, prazos e cláusulas. A homologação vale apenas para esta entidade e versão.",
  passos: [
    p(
      "",
      "homologado",
      "Homologar modelo",
      jur,
      "modelo:Modelo ativo:modelo|objeto:Origem e versão|inicio:Vigência:date|validade:Validade:date|obrigatorios:Campos obrigatórios separados por vírgula|parecer:Parecer e fundamento:area|ato:Aprovação:file",
    ),
  ],
  async validar({ c, d }) {
    const m = (
      await c.query("SELECT arquivo FROM jur_modelos WHERE id=$1 AND ativo", [
        d.modelo,
      ])
    ).rows[0];
    exigir(m?.arquivo && d.inicio <= d.validade, "Modelo ou período inválido.");
    d.hash = sha(m.arquivo);
  },
};
export function validarCampos(d: Record<string, unknown>, campos: string) {
  for (const chave of [
    "clube_nome",
    "clube_cnpj",
    "parte_nome",
    "parte_documento",
    "objeto",
    "vigencia_inicio",
    ...campos.split(",").map((k) => k.trim()),
  ]) {
    const v = Object.hasOwn(d, chave) ? String(d[chave] ?? "").trim() : "";
    exigir(
      v && !/^(a informar|não informado|—|pendente)$/i.test(v),
      "Campo obrigatório ausente — " + chave,
    );
  }
}
export const assinatura: Modelo = {
  nome: "Assinatura externa",
  grupo: 13,
  leitura,
  rota: "/juridico/contratos",
  texto:
    "A autorização interna não assina o contrato. Exporte a versão aprovada no Jurídico, assine pelo método aceito e importe o PDF original com a trilha.",
  passos: [
    p(
      "",
      "preparado",
      "Preparar envelope",
      jur,
      "minuta:Contrato aprovado:minuta|reserva:Proposta se esportivo:reserva:?|signatarios:Signatários e papéis:area|metodo:Método autorizado|validade:Prazo:date",
    ),
    p(
      "preparado",
      "autorizado",
      "Autorizar encaminhamento externo",
      pre,
      "parecer:Decisão",
      true,
    ),
    p(
      "autorizado",
      "importado",
      "Importar documento assinado",
      jur,
      "pdf:PDF assinado:file|prova:Trilha do provedor:file|data:Data da assinatura:date|referencia:Protocolo",
    ),
    p(
      "importado",
      "validado",
      "Validar integridade",
      jur,
      "parecer:Verificação de conteúdo, signatários e integridade|resumo:SHA-256 conferido",
    ),
    ...["cancelado", "recusado", "expirado"].map((a) =>
      p(
        "preparado,autorizado,importado",
        a,
        "Registrar estado " + a,
        jur,
        "parecer:Motivo",
      ),
    ),
  ],
  async validar({ c, id, d, e, u, acao: a }) {
    const k = (
      await c.query(
        `SELECT k.numero,k.versao_atual v,v.docx,v.dados,m.arquivo,g.dados modelo FROM jur_contratos k JOIN jur_versoes v ON v.contrato_id=k.id AND v.versao=k.versao_atual JOIN jur_modelos m ON m.id=v.modelo_id AND m.ativo JOIN gov_processos g ON g.tipo='biblioteca' AND g.entidade=k.entidade_id AND g.dados->>'modelo'=m.id::text WHERE k.id=$1 AND k.entidade_id=$2 AND k.status='aprovado' AND k.versao_revisada=k.versao_atual AND current_date BETWEEN (g.dados->>'inicio')::date AND (g.dados->>'validade')::date ORDER BY g.criado DESC LIMIT 1 FOR UPDATE OF k`,
        [d.minuta, e],
      )
    ).rows[0];
    exigir(
      k && k.modelo.hash === sha(k.arquivo),
      "Versão sem homologação jurídica vigente.",
    );
    validarCampos(k.dados, k.modelo.obrigatorios);
    if (a === "preparado") {
      d.objeto = k.numero + " · v" + k.v;
      d.hash = sha(k.docx);
      if (d.reserva)
        exigir(
          (
            await c.query(
              "SELECT 1 FROM fut_reservas r JOIN squad s ON s.id=r.atleta JOIN jur_partes j ON j.parceiro_id=s.parceiro_id WHERE r.id=$1 AND j.contrato_id=$2 AND r.expira>=current_date AND r.cancelada IS NULL",
              [d.reserva, d.minuta],
            )
          ).rowCount,
          "Proposta incompatível.",
        );
      await c.query(
        "INSERT INTO jur_envelopes(id,contrato,versao,hash,estado,proposta) VALUES($1,$2,$3,$4,$5,$6)",
        [id, d.minuta, k.v, d.hash, a, d.reserva || null],
      );
      return;
    }
    exigir(
      ["cancelado", "recusado", "expirado"].includes(a) || d.validade >= hoje(),
      "Envelope expirado.",
    );
    if (a === "importado") {
      const f = (
        await c.query(
          "SELECT hash FROM gov_arquivos WHERE id=$1 AND mime='application/pdf'",
          [d.pdf],
        )
      ).rows[0];
      exigir(f && d.data <= hoje(), "Confira PDF e data.");
      d.hashFinal = f.hash;
      d.importador = u.id;
    }
    if (a === "validado")
      exigir(
        d.importador !== u.id && d.resumo === d.hashFinal,
        "Revisão independente e hash idêntico obrigatórios.",
      );
    exigir(
      (
        await c.query(
          "UPDATE jur_envelopes SET estado=$2,final_pdf=$3,trilha=$4,validado_por=$5 WHERE id=$1 AND hash=$6 AND versao=$7 AND estado NOT IN('cancelado','recusado','expirado')",
          [
            id,
            a,
            d.pdf || null,
            d.prova || null,
            a === "validado" ? u.id : null,
            sha(k.docx),
            k.v,
          ],
        )
      ).rowCount,
      "Envelope inválido ou versão alterada.",
    );
  },
};
export interface Provedor {
  verificar: (corpo: string, assinatura: string, segredo: string) => boolean;
}
export const simulador: Provedor = {
  verificar(corpo, assinatura, segredo) {
    return (
      segredo.length >= 32 &&
      /^[a-f0-9]{64}$/.test(assinatura) &&
      timingSafeEqual(
        Buffer.from(assinatura, "hex"),
        createHmac("sha256", segredo).update(corpo).digest(),
      )
    );
  },
};
export async function registrarRetorno(
  c: C,
  p: Provedor,
  corpo: string,
  sinal: string,
  chave: string,
) {
  exigir(p.verificar(corpo, sinal, chave), "Assinatura inválida.");
  const r = z
    .object({
      id: z.uuid(),
      evento: z.uuid(),
      hash: z.string().length(64),
      status: z.enum(["recebido", "recusado", "expirado", "cancelado"]),
    })
    .parse(JSON.parse(corpo));
  const a = (
    await c.query(
      "SELECT * FROM jur_envelopes WHERE id=$1 AND hash=$2 FOR UPDATE",
      [r.id, r.hash],
    )
  ).rows[0];
  exigir(a, "Versão divergente.");
  const h = sha(corpo);
  const ant = (
    await c.query(
      "SELECT hash FROM jur_retorno WHERE envelope=$1 AND evento=$2",
      [r.id, r.evento],
    )
  ).rows[0];
  if (ant) {
    exigir(ant.hash === h, "Evento conflitante.");
    return false;
  }
  exigir(a.estado === "autorizado", "Envelope indisponível.");
  await c.query(
    "INSERT INTO jur_retorno(envelope,evento,hash) VALUES($1,$2,$3)",
    [r.id, r.evento, h],
  );
  if (r.status !== "recebido")
    await c.query("UPDATE jur_envelopes SET estado=$2 WHERE id=$1", [
      r.id,
      r.status,
    ]);
  return true;
}
