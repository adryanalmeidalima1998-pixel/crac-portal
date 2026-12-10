import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ContratoForm } from "@/components/contrato-form";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { obterContrato, opcoesContrato } from "@/server/juridico/contratos";
import { obterOportunidade } from "@/server/comercial/crm";

export const metadata = { title: "Gerar minuta" };

/** Nova minuta de contrato, ou de aditivo/distrato ligado a um contrato assinado (?pai=...&especie=aditivo|distrato). */
export default async function NovaMinuta({ searchParams }: { searchParams: Promise<{ tipo?: string; pai?: string; especie?: string; oportunidade?: string }> }) {
  const u = await exigirArea("juridico");
  const sp = await searchParams;
  const opcoes = await opcoesContrato(u);
  if (!opcoes.tipos.length) notFound();
  const especie = sp.especie === "aditivo" || sp.especie === "distrato" ? sp.especie : "contrato";
  const pai = especie !== "contrato" && sp.pai ? await obterContrato(u, sp.pai) : null;
  if (especie !== "contrato" && (!pai || !pai.pode_aditivo)) notFound();
  const tipo = pai ? pai.tipo_id : opcoes.tipos.find((t) => t.codigo === sp.tipo)?.id ?? opcoes.tipos[0].id;
  const hoje = hojeBR().iso;
  // Minuta a partir de uma oportunidade do CRM: já vem com o patrocinador, o valor e o objeto.
  const op = especie === "contrato" && sp.oportunidade ? await obterOportunidade(u, sp.oportunidade).catch(() => null) : null;
  if (pai && !opcoes.tipos.some((t) => t.id === pai.tipo_id)) notFound();
  return (
    <>
      <PageHead titulo={especie === "contrato" ? "Gerar minuta" : `${especie === "aditivo" ? "Aditivo" : "Distrato"} de ${pai!.numero}`} kicker="Gera o Word e o PDF numerados, como rascunho para revisão jurídica">
        <Link className="btn btn-ghost" href={pai ? `/juridico/contratos/${pai.id}` : "/juridico/minutas"}>Voltar</Link>
      </PageHead>
      <ContratoForm chave={randomUUID()} opcoes={opcoes} inicial={{
        id: null, especie, contrato_pai_id: pai?.id ?? null, pai_numero: pai?.numero ?? null, tipo_id: tipo, entidade_id: pai?.entidade_id ?? "",
        partes: pai ? pai.partes.map((p) => ({ parceiro_id: p.parceiro_id, papel: p.papel, representante: p.representante }))
          : op ? [{ parceiro_id: op.parceiro_id, papel: "Patrocinador", representante: op.contato_nome }] : [],
        oportunidade_id: op && !op.contrato_id ? op.id : null, oportunidade_rotulo: op ? `${op.numero} (${op.parceiro})` : null,
        objeto: op ? `Patrocínio${op.cota ? ` cota ${op.cota}` : ""} na temporada ${op.temporada}.` : "", vigencia_inicio: pai ? hoje : "", vigencia_fim: null, data_efeito: pai ? hoje : null, valor_total: op?.valor ?? 0, parcelas_qtd: null, primeiro_vencimento: null,
        intervalo_meses: pai?.intervalo_meses ?? 1, forma_pagamento: pai?.forma_pagamento ?? null, reajuste: pai?.reajuste ?? null, foro: pai?.foro ?? "Catalão/GO",
        clausulas_especificas: null, natureza_id: null, centro_custo_id: null, versao_atual: 0,
      }} />
    </>
  );
}
