import { passo as p, opcoes, type Modelo } from "./motor";
import { abrir, sha, exigir, cifrarImagem } from "./base";
opcoes.conteudo =
  "SELECT id,titulo nome FROM com_conteudos WHERE entidade_id=$1";
export const imprensa: Modelo = {
  nome: "Ficha de imprensa",
  grupo: 18,
  privado: true,
  leitura: "presidencia",
  rota: "/comercial/comunicacao",
  texto:
    "Use a identificação da ficha e uma autorização documental. A ficha de imprensa não lê dados clínicos, bancários ou de remuneração. Cada geração guarda a foto daquela versão.",
  passos: [
    p(
      "",
      "revisão",
      "Preparar ficha",
      "comercial",
      "conteudo:Pauta:conteudo|atleta:Atleta identificado:atleta|bio:Biografia esportiva autorizada:area|fonte:Fonte e período|licenca:Autorização de imagem:file|provisoria:Foto provisória autorizada:file:?",
    ),
    p(
      "revisão",
      "aprovado",
      "Aprovar ficha",
      "presidencia",
      "parecer:Revisão dos dados públicos",
      true,
    ),
    p(
      "revisão",
      "devolvido",
      "Devolver ficha",
      "presidencia",
      "parecer:Correção necessária",
      true,
    ),
  ],
  async validar({ c, d, e, id, acao, u }) {
    if (u.perfil === "comercial") {
      exigir(
        (
          await c.query(
            `SELECT 1 FROM com_conteudos a WHERE a.id=$1 AND a.entidade_id=$2 AND (a.responsavel_id=$3 OR a.criado_por=$3 OR EXISTS(SELECT 1 FROM gov_designacoes g WHERE g.entidade=a.entidade_id AND g.usuario=$3 AND g.funcao=CASE WHEN a.canal='crac_tv' THEN 'crac_tv' ELSE 'marketing' END AND g.revogada IS NULL AND current_date BETWEEN g.inicio AND g.fim))`,
            [d.conteudo, e, u.id],
          )
        ).rowCount,
        "Pauta de outra equipe editorial.",
      );
    }
    if (acao !== "revisão") return;
    const s = (
      await c.query(
        `SELECT s.nome,s.posicao,f.mime,f.dados FROM squad s JOIN fut_vinculos v ON s.id=v.atleta_id JOIN fut_equipes q ON q.id=v.equipe_id LEFT JOIN player_photos f ON f.id=s.foto_id WHERE s.id=$1 AND q.entidade_id=$2 AND s.ativo ORDER BY v.inicio DESC LIMIT 1`,
        [d.atleta, e],
      )
    ).rows[0];
    exigir(
      s && d.bio.length <= 460 && !/(\d[. -]?){8}|@/.test(d.bio),
      "Confira identificação e biografia pública de até 460 caracteres.",
    );
    if (!s.dados) {
      const ar = (
        await c.query("SELECT * FROM gov_arquivos WHERE id=$1", [
          d.provisoria || null,
        ])
      ).rows[0];
      exigir(ar, "Falta foto oficial ou provisória autorizada.");
      s.dados = abrir(ar.conteudo, ar.hash);
      s.mime = ar.mime;
      d.tarefa = "Produzir foto oficial";
    }
    exigir(["image/png", "image/jpeg"].includes(s.mime), "Use PNG ou JPEG.");
    d.objeto = s.nome;
    d.hash = sha(s.dados);
    await c.query("INSERT INTO com_retratos VALUES($1,$2,$3,$4,$5,$6,$7,$8)", [
      id,
      d.atleta,
      s.nome,
      s.posicao,
      cifrarImagem(s.dados, d.hash),
      s.mime,
      d.hash,
      !!d.tarefa,
    ]);
  },
};
