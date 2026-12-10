import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ContratoForm } from "@/components/contrato-form";
import { exigirArea } from "@/server/auth";
import { obterContrato, opcoesContrato } from "@/server/juridico/contratos";

export const metadata = { title: "Ajustar minuta" };

export default async function Editar({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("juridico");
  const k = await obterContrato(u, (await params).id);
  if (!k || !k.pode.editar) notFound();
  const opcoes = await opcoesContrato(u);
  return (
    <>
      <PageHead titulo={`Ajustar ${k.numero}`} kicker={`Gera a versão ${k.versao_atual + 1}; as anteriores e os anexos ficam guardados`}>
        <Link className="btn btn-ghost" href={`/juridico/contratos/${k.id}`}>Voltar</Link>
      </PageHead>
      <ContratoForm chave={randomUUID()} opcoes={opcoes} inicial={{
        id: k.id, especie: k.especie, contrato_pai_id: k.contrato_pai_id, pai_numero: k.pai_numero, tipo_id: k.tipo_id, entidade_id: k.entidade_id,
        partes: k.partes.map((p) => ({ parceiro_id: p.parceiro_id, papel: p.papel, representante: p.representante })), objeto: k.objeto, vigencia_inicio: k.vigencia_inicio,
        vigencia_fim: k.vigencia_fim, data_efeito: k.data_efeito, valor_total: k.valor_total, parcelas_qtd: k.parcelas_qtd, primeiro_vencimento: k.primeiro_vencimento,
        intervalo_meses: k.intervalo_meses, forma_pagamento: k.forma_pagamento, reajuste: k.reajuste, foro: k.foro, clausulas_especificas: k.clausulas_especificas,
        natureza_id: k.natureza_id, centro_custo_id: k.centro_custo_id, versao_atual: k.versao_atual,
      }} />
    </>
  );
}
