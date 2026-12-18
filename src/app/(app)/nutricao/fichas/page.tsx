import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { permite } from "@/lib/permissoes";
import { CATEGORIAS_FICHA } from "@/lib/nutricao/regras";
import { exigirArea } from "@/server/auth";
import { listarFichas } from "@/server/nutricao/cardapios";

export const metadata = { title: "Fichas de preparo" };
const q = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export default async function Fichas() {
  const u = await exigirArea("nutricao");
  if (!permite(u.perfil, "nut.nutricao", "cardapio")) notFound();
  const l = await listarFichas(u, { inativas: true });
  return (
    <>
      <PageHead titulo="Fichas de preparo" kicker="Ingredientes do catálogo do Estoque e rendimento em porções"><Link className="btn" href="/nutricao/fichas/nova">Nova ficha</Link></PageHead>
      {l.length === 0 ? <Vazio titulo="Nenhuma ficha"><p className="small">Cadastre as preparações (arroz, feijão, proteína...) para calcular a necessidade de alimentos dos cardápios.</p></Vazio> : (
        <div className="card table-wrap"><Acervo><table>
          <thead><tr><th>Ficha</th><th>Categoria</th><th className="num">Rendimento</th><th>Ingredientes</th><th className="num">Custo/porção</th></tr></thead>
          <tbody>{l.map((f) => {
            let custo = 0, ok = true;
            for (const i of f.ingredientes) { if (i.custo_referencia == null) { ok = false; continue; } const fator = i.unidade === i.unidade_item ? 1 : (i.unidade === "g" || i.unidade === "ml") ? 0.001 : 1; custo += i.quantidade * fator * i.custo_referencia; }
            return (
              <tr key={f.id} style={f.ativo ? undefined : { opacity: 0.55 }}>
                <td><Link href={`/nutricao/fichas/${f.id}`}>{f.nome}</Link>{!f.ativo && <span className="small muted"> · inativa</span>}</td>
                <td>{CATEGORIAS_FICHA[f.categoria]}</td><td className="num">{q(f.rendimento_porcoes)} porções</td>
                <td className="small">{f.ingredientes.map((i) => `${i.descricao} ${q(i.quantidade)} ${i.unidade}`).join(" · ")}</td>
                <td className="num">{ok && f.ingredientes.length ? (custo / f.rendimento_porcoes).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "-"}</td>
              </tr>
            );
          })}</tbody>
        </table></Acervo></div>
      )}
    </>
  );
}
