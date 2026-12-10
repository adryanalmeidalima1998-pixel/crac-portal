import { exigirArea } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { query } from "@/server/db";
import { Tabela } from "@/components/rotina-campos";
import { hojeBR } from "@/lib/periodo";
import { z } from "zod";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string }>;
}) {
  const u = await exigirArea("nutricao");
  const dia =
    z.iso.date().safeParse((await searchParams).dia).data ?? hojeBR().iso;
  const rows = await query(
    "SELECT i.nome,sum(q.capacidade)::int vagas,sum((SELECT count(*) FROM rh_ocupacoes o WHERE o.quarto=q.id AND daterange(o.inicio,o.saida) @> $1::date))::int ocupantes FROM rh_quartos q JOIN pat_imoveis i ON i.id=q.imovel WHERE i.entidade_id=ANY($2) GROUP BY i.id ORDER BY i.nome",
    [dia, await idsEntidades(u)],
  );
  return (
    <main>
      <h1>Lotação para o refeitório</h1>
      <form>
        <label>
          Dia
          <input type="date" name="dia" defaultValue={dia} />
        </label>
        <button className="btn">Consultar</button>
      </form>
      <Tabela
        colunas={["Unidade", "Vagas", "Ocupantes previstos"]}
        linhas={rows.map((r) => [r.nome, r.vagas, r.ocupantes])}
      />
    </main>
  );
}
