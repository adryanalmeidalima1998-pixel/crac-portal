import { passo as p, opcoes, type Modelo } from "./motor";
import { exigir, hoje } from "./base";
import { destinoAtual } from "../finance/tesouraria";
const adm = "administrativo",
  pre = "presidencia",
  leitura = "administrativo,presidencia",
  jur = "juridico";
opcoes.vinculo =
  "SELECT v.id,p.nome||' / '||v.funcao||' · '||v.inicio::text nome FROM rh_vinculos v JOIN rh_colaboradores h ON h.id=v.colaborador_id JOIN parceiros p ON p.id=h.parceiro_id WHERE h.entidade_id=$1";
export const admissao: Modelo = {
  nome: "Admissão e desligamento",
  grupo: 11,
  leitura: leitura + ",juridico",
  rota: "/rh",
  texto:
    "Cadastre primeiro a pessoa, o vínculo e os documentos no RH. Registre somente confirmação de aptidão. O prontuário permanece no departamento médico.",
  passos: [
    p(
      "",
      "pendente",
      "Iniciar admissão",
      adm,
      "vinculo:Vínculo:vinculo|atleta:Registro do atleta:atleta:?|usuario:Acesso PWA:usuario:?|validade:Revisar até:date|politica:Versão dos termos e privacidade|aceite:Ciência registrada:file",
    ),
    p(
      "pendente",
      "enquadrado",
      "Validar enquadramento",
      jur,
      "parecer:Enquadramento e contrato|exigencias:Documentos obrigatórios por tipo separados por vírgula|modelo:Referência da ficha contábil:text:?",
    ),
    p(
      "enquadrado",
      "conferido",
      "Conferir admissão",
      adm,
      "registro:Registro trabalhista ou fiscal|esportivo:Registro esportivo:text:?|aptidao:Confirmação quando exigida:=apta para admissão,não aplicável|comprovante:Conferência da contabilidade:file",
    ),
    p(
      "conferido",
      "formalizado",
      "Autorizar vínculo formal",
      pre,
      "parecer:Autorização",
      true,
    ),
    p(
      "formalizado",
      "desligado",
      "Desligar ou transferir",
      adm,
      "motivo:Operação:=desligamento,transferência|destino:Destino se transferência:text:?|acerto:Encaminhamento ao Jurídico e Financeiro|termo:Decisão de saída:file",
    ),
    p(
      "desligado",
      "devolvido",
      "Confirmar devoluções",
      adm,
      "devolucao:Termo de conferência de kit e bens:file",
    ),
  ],
  async validar({ c, d, e, id, acao: a, u }) {
    const v = (
      await c.query(
        `SELECT v.*,h.parceiro_id,p.tipo_pessoa,p.nome FROM rh_vinculos v JOIN rh_colaboradores h ON h.id=v.colaborador_id JOIN parceiros p ON p.id=h.parceiro_id WHERE v.id=$1 AND h.entidade_id=$2 FOR UPDATE OF v`,
        [d.vinculo, e],
      )
    ).rows[0];
    exigir(v, "Vínculo indisponível.");
    d.objeto = v.nome + " · " + v.funcao + " · " + v.tipo;
    if (a === "pendente") {
      if (d.atleta)
        exigir(
          (
            await c.query(
              "SELECT 1 FROM squad WHERE id=$1 AND parceiro_id=$2",
              [d.atleta, v.parceiro_id],
            )
          ).rowCount,
          "Atleta sem correspondência.",
        );
      if (d.usuario)
        exigir(
          (
            await c.query(
              "SELECT 1 FROM gov_designacoes WHERE entidade=$1 AND usuario=$2 AND parceiro=$3 AND funcao='acesso_pwa' AND revogada IS NULL AND current_date BETWEEN inicio AND fim",
              [e, d.usuario, v.parceiro_id],
            )
          ).rowCount,
          "Vincule o acesso PWA por ato de identidade.",
        );
      await c.query(
        "INSERT INTO rh_admissoes(id,vinculo,usuario,atleta) VALUES($1,$2,$3,$4)",
        [id, d.vinculo, d.usuario || null, d.atleta || null],
      );
    }
    if (["conferido", "formalizado"].includes(a)) {
      exigir(
        v.tipo !== "clt" || d.modelo,
        "Ficha oficial da Contabilidade pendente.",
      );
      exigir(!d.atleta || d.esportivo, "Registro esportivo pendente.");
      exigir(
        d.validade >= hoje() && (v.tipo === "pj") === (v.tipo_pessoa === "PJ"),
        "Validade ou tipo de pessoa incompatível.",
      );
      exigir(
        (
          await c.query(
            "SELECT 1 FROM jur_contratos k JOIN jur_partes j ON k.id=j.contrato_id WHERE k.id=$1 AND j.parceiro_id=$2 AND k.entidade_id=$3 AND k.status IN('vigente','assinado') AND k.data_assinatura IS NOT NULL",
            [v.contrato_id, v.parceiro_id, e],
          )
        ).rowCount,
        "Contrato assinado pendente.",
      );
      const docs = (
        await c.query(
          "SELECT lower(tipo) tipo FROM rh_documentos WHERE colaborador_id=$1 AND substituido_por IS NULL AND arquivo IS NOT NULL AND (vencimento IS NULL OR vencimento>=current_date)",
          [v.colaborador_id],
        )
      ).rows;
      for (const k of d.exigencias.split(","))
        exigir(
          docs.some((x) => x.tipo === k.trim().toLowerCase()),
          "Documento faltante ou vencido — " + k,
        );
      await destinoAtual(c, e, v.parceiro_id);
      if (a === "formalizado")
        await c.query(
          "UPDATE rh_admissoes SET formalizada=now() WHERE id=$1 AND encerrada IS NULL",
          [id],
        );
    }
    if (a === "desligado") {
      exigir(
        d.usuario !== u.id && (d.motivo !== "transferência" || d.destino),
        "Confira impedimento e destino.",
      );
      exigir(
        (
          await c.query(
            "UPDATE rh_vinculos SET fim=current_date WHERE id=$1 AND inicio<current_date AND (fim IS NULL OR fim>=current_date)",
            [v.id],
          )
        ).rowCount,
        "Confira período do vínculo.",
      );
    }
    if (a === "devolvido")
      exigir(
        (
          await c.query(
            "UPDATE rh_devolucoes SET concluida=now(),prova=$2 WHERE vinculo=$1 AND concluida IS NULL",
            [v.id, d.devolucao],
          )
        ).rowCount,
        "Devolução indisponível.",
      );
  },
};
export const presenca: Modelo = {
  nome: "Presença em atividade",
  grupo: 11,
  leitura,
  texto:
    "Registro identificado durante a atividade do clube. Correções exigem supervisão.",
  passos: [
    p(
      "",
      "registrado",
      "Registrar presença",
      adm,
      "objeto:Atividade|vinculo:Vínculo:vinculo|politica:Política vigente",
    ),
    p(
      "registrado",
      "corrigido",
      "Corrigir registro",
      pre,
      "horario:Horário corrigido:datetime-local|parecer:Justificativa",
      true,
    ),
  ],
  async validar({ c, d, acao }) {
    if (acao === "registrado") {
      exigir(
        (
          await c.query(
            "SELECT 1 FROM rh_vinculos WHERE id=$1 AND inicio<=current_date AND (fim IS NULL OR fim>current_date)",
            [d.vinculo],
          )
        ).rowCount,
        "Sem vínculo vigente.",
      );
      d.registro = new Date().toISOString();
    }
  },
};
