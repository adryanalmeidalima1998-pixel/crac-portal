import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ManutencaoForm } from "@/components/patrimonio-forms";
import { hojeBR } from "@/lib/periodo";
import { SITUACOES_MANUTENCAO } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { obterManutencao, opcoesManutencao } from "@/server/patrimonio/manutencoes";

export const metadata = { title: "Editar ordem de manutenção" };
export default async function EditarManutencao({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("patrimonio");
  const m = await obterManutencao(u, (await params).id);
  if (!m || !m.pode_conduzir || !SITUACOES_MANUTENCAO[m.situacao].aberta) notFound();
  const op = await opcoesManutencao(u);
  return (
    <>
      <PageHead titulo={`Editar ${m.numero}`} kicker={m.titulo}><Link className="btn btn-ghost" href={`/patrimonio/manutencoes/${m.id}`}>Voltar</Link></PageHead>
      <ManutencaoForm chave={randomUUID()} opcoes={op} hoje={hojeBR().iso} eu={u.id} trocaResponsavel={m.pode_trocar_responsavel} inicial={{
        id: m.id, imovel_id: m.imovel_id, bem_id: m.bem_id, titulo: m.titulo, descricao: m.descricao, tipo: m.tipo, prioridade: m.prioridade,
        responsavel_id: m.responsavel_id, prazo: m.prazo, custo_previsto: m.custo_previsto,
      }} />
    </>
  );
}
