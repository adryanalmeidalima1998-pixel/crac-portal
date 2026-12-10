import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { BaixaForm } from "@/components/estoque-movimento-forms";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { opcoesMovimento, saldosPorLocal } from "@/server/estoque";

export const metadata = { title: "Dar baixa" };

export default async function BaixaPagina({ searchParams }: { searchParams: Promise<{ item?: string; local?: string }> }) {
  const u = await exigirArea("estoque");
  if (!permite(u.perfil, "est.estoque", "baixar")) notFound();
  const sp = await searchParams;
  const [opcoes, saldos] = await Promise.all([opcoesMovimento(), saldosPorLocal(u, {})]);
  return (
    <>
      <PageHead titulo="Dar baixa" kicker="Saída do estoque com motivo e destino (setor, requisição, dispensação)" />
      <div className="card">
        <BaixaForm itens={opcoes.itens} locais={opcoes.locais} centros={opcoes.centros} requisicoes={opcoes.requisicoes} chave={randomUUID()} hoje={hojeBR().iso}
          saldos={saldos.map((s) => ({ item_id: s.item_id, local_id: s.local_id, disponivel: s.disponivel }))} inicial={{ item_id: sp.item, local_id: sp.local }} />
      </div>
    </>
  );
}
