import { passo, opcoes, type Modelo, type Dados } from "./motor";
import { exigir, sha, hoje, cent, type C } from "./base";
import { validarCampos } from "./assinatura";
import { preencherModelo, validarModelo } from "../juridico/documentos";
import { data, moeda } from "@/lib/format";
import PizZip from "pizzip";

opcoes.propostaVigente =
  "SELECT r.id,(g.dados->>'objeto')||' · '||s.nome||' · v'||g.versao nome FROM fut_reservas r JOIN gov_processos g ON g.id=r.id JOIN squad s ON s.id=r.atleta WHERE g.entidade=$1 AND g.estado='reservada' AND r.cancelada IS NULL AND r.expira>=current_date";
opcoes.homologacao =
  "SELECT g.id,(g.dados->>'objeto')||' · '||m.nome nome FROM gov_processos g JOIN jur_modelos m ON m.id=(g.dados->>'modelo')::uuid WHERE g.tipo='biblioteca' AND g.entidade=$1 AND m.ativo AND m.origem='juridico' AND current_date BETWEEN (g.dados->>'inicio')::date AND (g.dados->>'validade')::date";
type Matriz = {
  id: string;
  arquivo: Buffer;
  hash: string;
  obrigatorios: string;
};
export function montar(dados: Dados, modelos: Matriz[]) {
  exigir(
    modelos.length >= 1 &&
      modelos.length <= 4 &&
      new Set(modelos.map((m) => m.id)).size === modelos.length,
    "Selecione até quatro modelos distintos.",
  );
  const zip = new PizZip();
  const entradas = modelos.map((m, i) => {
    exigir(sha(m.arquivo) === m.hash, "Modelo alterado após homologação.");
    validarCampos(dados, m.obrigatorios);
    const tags = validarModelo(m.arquivo, dados);
    exigir(
      [
        "situacao_documento",
        "proposta_id",
        "proposta_versao",
        "parte_nome",
        "clube_nome",
      ].every((t) => tags.includes(t)) &&
        tags.every((t) => Object.hasOwn(dados, t) && dados[t]),
      "Confira a identificação da proposta, as partes, o aviso de minuta e as variáveis do modelo.",
    );
    const arquivo = preencherModelo(m.arquivo, dados);
    zip.file("minuta-" + (i + 1) + ".docx", arquivo);
    return { modelo: m.id, original: m.hash, resultado: sha(arquivo) };
  });
  const resumo = sha(
    JSON.stringify([dados, entradas.map((x) => [x.modelo, x.original])]),
  );
  zip.file(
    "manifesto.json",
    JSON.stringify(
      {
        uso: "Minutas para revisão. Sem efeito de assinatura.",
        proposta: dados.proposta_id,
        versao: dados.proposta_versao,
        resumo,
        entradas,
      },
      null,
      2,
    ),
  );
  return { resumo, zip };
}
export async function gerarPacote(c: C, e: string, d: Dados) {
  const r = (
    await c.query(
      `SELECT g.dados,g.versao,s.id atleta,p.nome,p.documento,e.nome clube,e.cnpj,r.valor
 FROM gov_processos g JOIN fut_reservas r ON r.id=g.id JOIN entidades e ON e.id=g.entidade
 JOIN squad s ON s.id=r.atleta JOIN parceiros p ON p.id=s.parceiro_id
 WHERE g.tipo='proposta' AND g.id=$1 AND g.entidade=$2 AND g.estado='reservada' AND r.cancelada IS NULL AND r.expira>=$3 AND p.ativo FOR SHARE OF g,r,p,s,e`,
      [d.proposta, e, hoje()],
    )
  ).rows[0];
  exigir(
    r &&
      r.dados.atleta === String(r.atleta) &&
      cent(r.valor) === cent(r.dados.total),
    "Confira reserva vigente, identificação e valor do atleta.",
  );
  const modelos: Matriz[] = [];
  for (const id of [d.primeiro, d.segundo, d.terceiro, d.quarto].filter(
    Boolean,
  )) {
    const m = (
      await c.query(
        `SELECT m.id,m.arquivo,g.dados->>'hash' hash,g.dados->>'obrigatorios' obrigatorios FROM gov_processos g JOIN jur_modelos m ON m.id=(g.dados->>'modelo')::uuid WHERE g.id=$1 AND g.tipo='biblioteca' AND g.entidade=$2 AND m.ativo AND m.origem='juridico' AND $3::date BETWEEN (g.dados->>'inicio')::date AND (g.dados->>'validade')::date FOR SHARE OF g,m`,
        [id, e, hoje()],
      )
    ).rows[0];
    exigir(m, "Modelo sem aprovação jurídica válida nesta entidade.");
    modelos.push(m);
  }
  const p = r.dados;
  exigir(
    ["mensal", "unico", "beneficios", "total"].every(
      (k) =>
        p[k] !== null &&
        p[k] !== undefined &&
        String(p[k]).trim() !== "" &&
        Number.isFinite(+p[k]) &&
        +p[k] >= 0,
    ) &&
      p.inicio &&
      p.fim &&
      p.inicio <= p.fim,
    "Confira os valores e a vigência da proposta.",
  );
  const resultado = montar(
    {
      situacao_documento: "MINUTA PARA REVISÃO · SEM ASSINATURA",
      proposta_id: d.proposta,
      proposta_versao: String(r.versao),
      atleta_id: String(r.atleta),
      clube_nome: r.clube,
      clube_cnpj: r.cnpj,
      parte_nome: r.nome,
      parte_documento: r.documento,
      objeto: p.objeto,
      vigencia_inicio: data(p.inicio),
      vigencia_fim: data(p.fim),
      mensal_proposto: moeda(+p.mensal),
      beneficios_mensais: moeda(+p.beneficios),
      custo_unico: moeda(+p.unico),
      custo_reservado: moeda(+p.total),
    },
    modelos,
  );
  return { ...resultado, versao: String(r.versao) };
}
export const minutas: Modelo = {
  grupo: 13,
  nome: "Pacote de minutas esportivas",
  leitura: "juridico,presidencia",
  rota: "/juridico",
  texto:
    "Use modelos homologados para esta entidade e a mesma proposta reservada. Cada minuta requer revisão própria no Jurídico. Verifique se o valor se refere a salário, imagem, auxílio ou outro componente antes de formalizar.",
  passos: [
    passo(
      "",
      "preparado",
      "Preparar minutas",
      "juridico",
      "objeto:Identificação do pacote|proposta:Reserva vigente:propostaVigente|primeiro:Modelo principal:homologacao|segundo:Segundo modelo:homologacao:?|terceiro:Terceiro modelo:homologacao:?|quarto:Quarto modelo:homologacao:?",
    ),
  ],
  async validar({ c, e, d }) {
    const r = await gerarPacote(c, e, d);
    d.resumo = r.resumo;
    d.versaoProposta = r.versao;
  },
};
