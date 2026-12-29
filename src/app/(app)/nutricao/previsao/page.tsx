import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHead } from "@/components/ui";
import { exigirArea } from "@/server/auth";
import { hoje, ErroNutricao } from "@/server/nutricao/comum";
import { intervalo, previsao } from "@/server/nutricao/previsao";
import { Restricao, producao } from "@/server/nutricao/semana";
import { Calculadora } from "./calculadora";
export const metadata = { title: "Previsão de insumos" };
export default async function Previsao({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; duracao?: string }>;
}) {
  const u = await exigirArea("nutricao");
  if (!producao(u)) notFound();
  const sp = await searchParams;
  const p = intervalo.safeParse({
    inicio: sp.inicio ?? hoje(),
    duracao: sp.duracao ?? 7,
  });
  if (!p.success)
    return (
      <p>
        Selecione uma data a partir de hoje e de um a sete dias.{" "}
        <Link href="/nutricao/previsao">Reiniciar previsão</Link>
      </p>
    );
  const d = await previsao(u, p.data).catch((e) => {
    if (e instanceof Restricao) notFound();
    if (e instanceof ErroNutricao) return null;
    throw e;
  });
  return (
    <>
      <PageHead
        titulo="Previsão de insumos"
        kicker="Elenco profissional · planejamento da cozinha"
      >
        <Link className="btn btn-ghost" href="/nutricao/semana">
          Cardápio semanal
        </Link>
      </PageHead>
      {d ? (
        <Calculadora
          key={p.data.inicio + "-" + p.data.duracao}
          d={d}
          hoje={hoje()}
          chave={randomUUID()}
          editar={u.perfil === "admin" || u.perfil === "nutricao"}
        />
      ) : (
        <p className="card">
          Aguardando o cardápio semanal do elenco. A Nutrição pode publicá-lo em
          Refeições do elenco.
        </p>
      )}
    </>
  );
}
