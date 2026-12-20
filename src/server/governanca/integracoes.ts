import { type Modelo, passo as p } from "./motor";
import { transaction } from "../db";
import { type U, exigir, acesso, sha, evento } from "./base";
import { lerVendas } from "./comercial";
import { piloto } from "./piloto";
export const catalogo = [
  [
    piloto,
    "Executivo e fisiologia",
    "Teste isolado até março de 2027",
    "Conferência local de arquivo autorizado na Operação",
  ],
  ["Bancos", "Tesouraria", "Extratos OFX e CSV", "Prévia e conciliação manual"],
  [
    "Fiscal",
    "Contabilidade",
    "XML e originais autorizados",
    "Conferência documental",
  ],
  [
    "Certidões e sanções",
    "Jurídico",
    "Convênio e escopo pendentes",
    "Consulta humana por órgão",
  ],
  [
    "Assinatura",
    "Jurídico",
    "Fornecedor pendente",
    "Importação de PDF e trilha",
  ],
  [
    "Logística",
    "Supervisão",
    "Acesso em avaliação",
    "Agenda e operação internas",
  ],
  [
    "Base Radar",
    "Executivo",
    "Leitura externa pendente de autorização",
    "Scouting local",
  ],
  [
    "Ingresso S.A.",
    "Comercial",
    "API financeira pendente",
    "Relatórios por partida",
  ],
  [
    "Store · FUBEC · Toledo",
    "Comercial",
    "Layout de repasse a confirmar",
    "Conferência de lote",
  ],
  [
    "Redes sociais",
    "Marketing e CRAC TV",
    "Sem publicação automática",
    "Aprovação e evidência manual",
  ],
  [
    "CBF e federação",
    "Supervisão",
    "Layout oficial pendente",
    "Relação interna",
  ],
  [
    "GPS",
    "Fisiologia",
    "Sem conector de dispositivo homologado",
    "Importação autorizada por arquivo",
  ],
  [
    "CAPT",
    "Presidência",
    "Identificação pendente",
    "Confirmar nome e finalidade",
  ],
  [
    "Gestão web",
    "Presidência",
    "Identificação pendente",
    "Confirmar nome e finalidade",
  ],
] as const;
const adm = "admin",
  leitura = "admin,presidencia";
export const integracao: Modelo = {
  nome: "Catálogo de integrações",
  grupo: 22,
  leitura,
  texto:
    "Todas as conexões externas aguardam validação. Registre referências documentais e o método de autenticação sem incluir senhas ou tokens. Nenhuma ação desta tela ativa produção.",
  passos: [
    p(
      "",
      "levantamento",
      "Cadastrar responsável",
      adm,
      "canal:Canal:=" +
        catalogo.map((x) => x[0]).join(",") +
        "|responsavel:Responsável:usuario|objeto:Escopo e finalidade|fonte:Referência oficial:text:?|manual:Procedimento manual",
    ),
    p(
      "levantamento,pendente",
      "em avaliação",
      "Submeter documentação",
      adm,
      "contrato:Contrato e licença|metodo:Método de autenticação|schema:Formato e versão|volume:Volume e frequência|custo:Custo e excedentes|limites:Quotas|retencao:Retenção e descarte|tratamento:Processamento e localização|documento:Evidência de autorização:file",
    ),
    p(
      "em avaliação",
      "pendente",
      "Pedir correção",
      "presidencia",
      "parecer:Motivo",
      true,
    ),
    p(
      "em avaliação",
      "apto para teste",
      "Autorizar teste isolado",
      "presidencia",
      "parecer:Condições e prazo",
      true,
    ),
  ],
  async validar({ d, acao }) {
    if (acao === "apto para teste")
      exigir(d.fonte, "Confirme a fonte oficial.");
  },
};
const canal = "sintetico-vendas",
  versao = 1;
const padrao =
  "ticket;tipo;data;bruto;taxa;repasse\nTESTE-A;venda;2026-01-01;42;2;20";
export async function ensaio(u: U, e: string, falhar: boolean) {
  await acesso(u, e, [adm]);
  const hash = sha(padrao);
  return transaction(async (c) => {
    await c.query(
      "INSERT INTO gov_importacoes(entidade,canal,versao,hash,autor) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
      [e, canal, versao, hash, u.id],
    );
    const r = (
      await c.query(
        "SELECT * FROM gov_importacoes WHERE entidade=$1 AND canal=$2 AND versao=$3 AND hash=$4 FOR UPDATE",
        [e, canal, versao, hash],
      )
    ).rows[0];
    if (["conferência", "reconciliado"].includes(r.estado))
      return "Lote sintético já processado. Nenhuma duplicação.";
    exigir(r.tentativas < 5, "Limite do ensaio atingido. Revise o histórico.");
    await c.query(
      "UPDATE gov_importacoes SET estado='processando',tentativas=tentativas+1 WHERE id=$1",
      [r.id],
    );
    let resultado = null;
    try {
      if (falhar) throw new Error("Simulação");
      const rows = lerVendas(padrao);
      resultado = {
        linhas: rows.length,
        repasseCentavos: rows.reduce((n, x) => n + x.repasse, 0),
      };
    } catch {
      resultado = null;
    }
    const status = resultado ? "conferência" : "falha";
    await c.query(
      "UPDATE gov_importacoes SET estado=$2,atualizado=now(),falha=$3,resultado=$4 WHERE id=$1",
      [
        r.id,
        status,
        resultado
          ? null
          : "Origem de teste indisponível. Use o fluxo manual ou tente novamente.",
        resultado,
      ],
    );
    await evento(c, u, e, "importacao", r.id, status, {
      hash,
      versao,
      resultado,
    });
    return resultado
      ? "Lote de teste conferido. Repasse simulado de R$ 20,00. Nenhum lançamento."
      : "Falha simulada registrada. O fluxo manual continua disponível.";
  });
}
