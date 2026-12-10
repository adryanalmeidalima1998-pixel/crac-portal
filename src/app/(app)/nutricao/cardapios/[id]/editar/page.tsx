import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { CardapioForm } from "@/components/nutricao-forms";
import { exigirArea } from "@/server/auth";
import { listarFichas, obterCardapio } from "@/server/nutricao/cardapios";

export const metadata = { title: "Editar cardápio" };
export default async function EditarCardapio({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("nutricao", "editar");
  const k = await obterCardapio(u, (await params).id);
  if (!k || !k.pode_editar) notFound();
  return (
    <>
      <PageHead titulo="Editar cardápio" kicker={k.data.split("-").reverse().join("/")}><Link className="btn btn-ghost" href={`/nutricao/cardapios/${k.id}`}>Voltar</Link></PageHead>
      <CardapioForm chave={randomUUID()} fichas={await listarFichas(u)} inicial={{ id: k.id, data: k.data, publico: k.publico, observacao: k.observacao,
        refeicoes: k.refeicoes.map((r) => ({ tipo: r.tipo, horario: r.horario, porcoes_previstas: r.porcoes_previstas, preparos: r.preparos.map((p) => ({ ficha_id: p.ficha_id, porcoes: p.porcoes })) })) }} />
    </>
  );
}
