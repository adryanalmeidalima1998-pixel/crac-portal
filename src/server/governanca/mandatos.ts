import { passo as p, type Modelo } from "./motor";
import { exigir, hoje } from "./base";
export const mandato: Modelo = {
  grupo: 21,
  nome: "Designações formais",
  leitura: "admin,presidencia",
  texto:
    "Identifique a pessoa e o ato institucional. A designação complementa o perfil de acesso. O indicado não aprova o próprio mandato.",
  passos: [
    p(
      "",
      "análise",
      "Propor designação",
      "admin",
      "objeto:Ato de designação|funcao:Função:=solicitante,presidente,tesoureiro,nota_diretor,acesso_pwa,marketing,crac_tv|usuario:Usuário:usuario|parceiro:Pessoa vinculada:parceiro:?|inicio:Início:date|validade:Validade:date|teto:Alçada em reais:number|ato:Ato formal:file",
    ),
    p(
      "análise",
      "vigente",
      "Aprovar mandato",
      "presidencia",
      "parecer:Confirmação de competência",
      true,
    ),
    p(
      "vigente",
      "revogado",
      "Revogar mandato",
      "presidencia",
      "parecer:Motivo e ato de revogação",
    ),
  ],
  async validar({ c, d, e, u, acao }) {
    if (acao === "revogado") {
      await c.query(
        "UPDATE gov_designacoes SET revogada=now() WHERE id=$1 AND entidade=$2 AND revogada IS NULL",
        [d.mandato, e],
      );
      return;
    }
    exigir(
      d.inicio <= d.validade && d.validade >= hoje() && d.objeto.length >= 7,
      "Ato e vigência obrigatórios.",
    );
    if (["solicitante", "nota_diretor", "acesso_pwa"].includes(d.funcao))
      exigir(d.parceiro, "Vincule a pessoa.");
    if (acao === "vigente") {
      exigir(d.usuario !== u.id, "O indicado não aprova a própria designação.");
      const a = (
        await c.query(
          "SELECT u.perfil FROM usuarios u JOIN usuario_entidades ue ON ue.usuario_id=u.id WHERE u.id=$1 AND ue.entidade_id=$2 AND u.ativo FOR UPDATE OF u",
          [d.usuario, e],
        )
      ).rows[0];
      exigir(
        a &&
          (d.funcao !== "tesoureiro" || a.perfil === "financeiro") &&
          (d.funcao !== "presidente" || a.perfil === "presidencia"),
        "Confira perfil e entidade.",
      );
      exigir(
        !(
          await c.query(
            "SELECT 1 FROM gov_designacoes WHERE entidade=$1 AND usuario=$2 AND funcao=$3 AND revogada IS NULL AND inicio<=$5 AND fim>=$4",
            [e, d.usuario, d.funcao, d.inicio, d.validade],
          )
        ).rowCount,
        "Já há mandato neste período.",
      );
      d.mandato = (
        await c.query(
          "INSERT INTO gov_designacoes(entidade,usuario,funcao,parceiro,inicio,fim,teto,ato) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
          [
            e,
            d.usuario,
            d.funcao,
            d.parceiro || null,
            d.inicio,
            d.validade,
            d.teto,
            d.objeto,
          ],
        )
      ).rows[0].id;
    }
  },
};
