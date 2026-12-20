import { acesso, evento, exigir, sha, type U } from "../governanca/base";
import { query, transaction } from "../db";
export const lote =
  "e5a0bac0b855cea4ea1b0e5a5f7aa5eba390487efaead014ff3c0f1dbb3647bb";
export interface Item {
  codigo: string;
  grupo: string;
  descricao: string;
  origem: string;
  normal: number;
  campanha: number | null;
  semestral?: number;
  anual?: number;
  prazo?: string;
  meio?: string;
  unidade: string;
}
export async function carregar(u: U, e: string, f: File) {
  await acesso(u, e, ["admin", "comercial"]);
  exigir(f instanceof File && f.size <= 250000, "Escolha o lote Onda Azul.");
  const b = Buffer.from(await f.arrayBuffer());
  exigir(
    sha(b) === lote,
    "O arquivo não corresponde ao lote conferido de 2027.",
  );
  const itens: Item[] = JSON.parse(b.toString()).itens;
  return transaction(async (c) => {
    exigir(
      (
        await c.query(
          "SELECT id FROM entidades WHERE id=$1 AND ativa FOR UPDATE",
          [e],
        )
      ).rowCount,
      "Entidade inativa.",
    );
    const dados = itens.map((i) => ({
      ...i,
      objeto: i.codigo + " · " + i.descricao,
      temporada: "2027",
      canal: i.codigo.startsWith("OA") ? "Estádio" : "CRAC TV",
      quantidade: i.campanha ? "1" : "0",
      exclusivo: "sim",
      referencia: (i.normal / 100).toFixed(2),
      lote,
    }));
    const novos = await c.query(
      `INSERT INTO gov_processos(entidade,tipo,autor,estado,dados)
 SELECT $1,'direito',$2,CASE WHEN d->>'canal'='Estádio' THEN 'disponível' ELSE 'referência' END,d
 FROM jsonb_array_elements($3::jsonb) d ON CONFLICT DO NOTHING RETURNING id`,
      [e, u.id, JSON.stringify(dados)],
    );
    const r = await c.query(
      "SELECT count(*)::int n FROM gov_processos WHERE entidade=$1 AND tipo='direito' AND dados->>'lote'=$2 AND NOT (dados ? 'modelo')",
      [e, lote],
    );
    exigir(
      r.rows[0].n === itens.length,
      "Já existe um código com outra origem. Confira o inventário.",
    );
    for (const n of novos.rows)
      await evento(c, u, e, "direito", n.id, "Importação Onda Azul", { lote });
    return (
      novos.rows.length +
      " itens incluídos · 226 posições e 27 referências da TV."
    );
  });
}
export async function criarInsercao(u: U, e: string, id: string, ref: string) {
  await acesso(u, e, ["comercial"]);
  exigir(
    /^[A-Za-z0-9_-]{1,24}$/.test(ref),
    "Use um código único de até 24 letras, números ou traços.",
  );
  return transaction(async (c) => {
    const item = (
      await c.query(
        "SELECT dados FROM gov_processos WHERE id=$1 AND entidade=$2 AND tipo='direito' AND estado='referência' AND dados->>'lote'=$3",
        [id, e, lote],
      )
    ).rows[0]?.dados;
    exigir(item, "Plano ou inserção não encontrado.");
    const codigo = item.codigo + "-" + ref.toUpperCase();
    const d = {
      ...item,
      codigo,
      quantidade: "1",
      objeto: codigo + " · " + item.descricao,
      modelo: id,
    };
    const r = await c.query(
      "INSERT INTO gov_processos(entidade,tipo,autor,estado,dados) VALUES($1,'direito',$2,'disponível',$3) RETURNING id",
      [e, u.id, d],
    );
    await evento(
      c,
      u,
      e,
      "direito",
      r.rows[0].id,
      "Abertura de unidade CRAC TV",
      { codigo, id },
    );
    return "Unidade " + codigo + " liberada para proposta.";
  });
}
export type Linha = {
  id: string;
  dados: Item & { canal: string; modelo?: string };
  estado: string;
  pacote: string | null;
  parceiro: string | null;
  responsavel: string | null;
  contrato: string | null;
  numero: string | null;
  bruto: number;
  troca: number;
  bens: number;
  recebido: number;
  permuta: string | null;
  titulo: string | null;
  validacao: string | null;
};
export async function mapa(u: U, e: string) {
  await acesso(u, e, ["presidencia", "comercial", "admin", "financeiro"]);
  return query<Linha>(
    `SELECT d.id,d.dados,coalesce(p.estado,d.estado) estado,p.id pacote,
 coalesce(pa.nome_fantasia,pa.nome) parceiro,coalesce(us.nome,o.responsavel_nome) responsavel,
 k.id contrato,k.numero,k.status validacao,(k.valor_total*100)::bigint bruto,
 x.id permuta,((x.dados->>'bruto')::numeric*100-(x.dados->>'dinheiro')::numeric*100)::bigint troca,
 (SELECT sum(m.valor)*100 FROM com_permutas m WHERE m.processo=x.id)::bigint bens,
 t.id titulo,(SELECT sum(b.valor)*100 FROM fin_parcelas f JOIN fin_baixas b ON b.parcela_id=f.id WHERE f.titulo_id=t.id AND b.estornada_em IS NULL)::bigint recebido
 FROM gov_processos d
 LEFT JOIN LATERAL (SELECT g.* FROM gov_processos g WHERE g.entidade=d.entidade AND g.tipo='pacote' AND g.dados->>'direito'=d.id::text AND g.estado IN ('reservado','vendido','entregue') LIMIT 1) p ON true
 LEFT JOIN com_oportunidades o ON o.id::text=p.dados->>'oportunidade' AND o.entidade_id=d.entidade
 LEFT JOIN usuarios us ON us.id=o.responsavel_id LEFT JOIN parceiros pa ON pa.id=o.parceiro_id
 LEFT JOIN jur_contratos k ON k.id=o.contrato_id AND k.id::text=p.dados->>'contrato' AND k.entidade_id=d.entidade
 LEFT JOIN gov_processos x ON x.entidade=d.entidade AND x.tipo='permuta' AND x.dados->>'contrato'=k.id::text AND x.dados->>'direito'=d.id::text
 LEFT JOIN fin_titulos t ON t.id=k.titulo_id AND t.tipo='receber' AND t.entidade_id=d.entidade AND t.cancelado_em IS NULL
 WHERE d.entidade=$1 AND d.tipo='direito' AND d.dados->>'lote'=$2 ORDER BY d.dados->>'codigo'`,
    [e, lote],
  );
}
export function totais(itens: Linha[]) {
  const contratos = new Set<string>(),
    titulos = new Set<string>();
  let bruto = 0,
    troca = 0,
    bens = 0,
    recebido = 0;
  for (const i of itens) {
    if (
      !i.contrato ||
      contratos.has(i.contrato) ||
      !["assinado", "vigente", "encerrado"].includes(i.validacao || "")
    )
      continue;
    contratos.add(i.contrato);
    bruto += Number(i.bruto || 0);
    troca += Number(i.troca || 0);
    bens += Number(i.bens || 0);
    if (i.titulo && !titulos.has(i.titulo)) {
      titulos.add(i.titulo);
      recebido += Number(i.recebido || 0);
    }
  }
  return { bruto, troca, bens, recebido };
}
