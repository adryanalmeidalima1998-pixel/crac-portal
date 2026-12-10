import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ContratoForm } from "@/components/contrato-form";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { obterContrato, opcoesContrato } from "@/server/juridico/contratos";
import { obterOportunidade } from "@/server/comercial/crm";
import { obterImovel } from "@/server/patrimonio/imoveis";
import { obterAtleta } from "@/server/futebol/elenco";
import { parametros } from "@/server/patrimonio/comum";
import { TIPO_DO_PAPEL, VINCULOS, type Papel } from "@/lib/patrimonio/regras";

export const metadata = { title: "Gerar minuta" };

/** Nova minuta de contrato, ou de aditivo/distrato ligado a um contrato assinado (?pai=...&especie=aditivo|distrato). */
export default async function NovaMinuta({ searchParams }: { searchParams: Promise<{ tipo?: string; pai?: string; especie?: string; oportunidade?: string; imovel?: string; papel?: string; atleta?: string }> }) {
  const u = await exigirArea("juridico");
  const sp = await searchParams;
  const opcoes = await opcoesContrato(u);
  if (!opcoes.tipos.length) notFound();
  const especie = sp.especie === "aditivo" || sp.especie === "distrato" ? sp.especie : "contrato";
  const pai = especie !== "contrato" && sp.pai ? await obterContrato(u, sp.pai) : null;
  if (especie !== "contrato" && (!pai || !pai.pode_aditivo)) notFound();
  // Minuta de locação aberta pelo imóvel (Patrimônio > CRAC Propriedades): tipo pelo papel do clube, imóvel e entidade configurada.
  const papel: Papel | null = sp.papel === "locador" || sp.papel === "locatario" ? sp.papel : null;
  const imovel = especie === "contrato" && sp.imovel && papel ? await obterImovel(u, sp.imovel) : null;
  if (sp.imovel && papel && !imovel) notFound();
  const prm = imovel ? await parametros() : null;
  // Minuta aberta pela ficha do atleta (Futebol): contrato de imagem com o atleta como parte, se ele estiver no cadastro de parceiros.
  const atleta = especie === "contrato" && sp.atleta && /^\d+$/.test(sp.atleta) ? await obterAtleta(u, Number(sp.atleta)) : null;
  if (sp.atleta && !atleta) notFound();
  const tipoCodigo = imovel && papel ? TIPO_DO_PAPEL[papel] : atleta ? (sp.tipo && opcoes.tipos.some((t) => t.codigo === sp.tipo && t.modulo === "futebol") ? sp.tipo : "imagem_atleta") : sp.tipo;
  if (imovel && !opcoes.tipos.some((t) => t.codigo === tipoCodigo)) notFound();
  const tipo = pai ? pai.tipo_id : opcoes.tipos.find((t) => t.codigo === tipoCodigo)?.id ?? opcoes.tipos[0].id;
  const endereco = imovel ? [imovel.endereco, imovel.cidade && imovel.uf ? `${imovel.cidade}/${imovel.uf}` : imovel.cidade].filter(Boolean).join(", ") : "";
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
        id: null, especie, contrato_pai_id: pai?.id ?? null, pai_numero: pai?.numero ?? null, tipo_id: tipo, entidade_id: pai?.entidade_id ?? prm?.entidade_id ?? "",
        partes: pai ? pai.partes.map((p) => ({ parceiro_id: p.parceiro_id, papel: p.papel, representante: p.representante }))
          : op ? [{ parceiro_id: op.parceiro_id, papel: "Patrocinador", representante: op.contato_nome }]
          : atleta ? [{ parceiro_id: atleta.parceiro_id ?? "", papel: "Cedente", representante: null }]
          : imovel && papel === "locatario" && imovel.proprietario_id ? [{ parceiro_id: imovel.proprietario_id, papel: "Locador", representante: null }]
          : imovel ? [{ parceiro_id: "", papel: papel === "locador" ? "Locatário" : "Locador", representante: null }] : [],
        oportunidade_id: op && !op.contrato_id ? op.id : null, oportunidade_rotulo: op ? `${op.numero} (${op.parceiro})` : null,
        atleta_id: atleta?.id ?? null, atleta_rotulo: atleta ? `${atleta.nome}${atleta.atual ? ` (${atleta.atual.equipe})` : ""}` : null,
        imovel_id: imovel?.id ?? null, imovel_rotulo: imovel ? `${imovel.codigo} · ${imovel.pai ? `${imovel.pai} > ` : ""}${imovel.nome}` : null, entidade_rotulo: prm?.entidade ?? null,
        objeto: atleta ? `Cessão do direito de uso de imagem, nome, apelido e voz do atleta ${atleta.nome}, vinculado ao clube${atleta.atual ? ` na equipe ${atleta.atual.equipe}` : ""}.`
          : op ? `Patrocínio${op.cota ? ` cota ${op.cota}` : ""} na temporada ${op.temporada}.`
          : imovel ? `Locação do imóvel ${imovel.pai ? `${imovel.pai}, espaço ` : ""}${imovel.nome}${endereco ? `, situado em ${endereco}` : ""}${imovel.matricula ? `, matrícula ${imovel.matricula}` : ""}${imovel.area_m2 ? `, com ${imovel.area_m2.toLocaleString("pt-BR")} m²` : ""} (${VINCULOS[imovel.tipo_vinculo].toLowerCase()}), para ${papel === "locador" ? "uso pelo locatário" : "uso do clube"}.` : "", vigencia_inicio: pai ? hoje : "", vigencia_fim: null, data_efeito: pai ? hoje : null, valor_total: op?.valor ?? 0, parcelas_qtd: null, primeiro_vencimento: null,
        intervalo_meses: pai?.intervalo_meses ?? 1, forma_pagamento: pai?.forma_pagamento ?? null, reajuste: pai?.reajuste ?? null, foro: pai?.foro ?? "Catalão/GO",
        clausulas_especificas: null, natureza_id: null, centro_custo_id: null, versao_atual: 0,
      }} />
    </>
  );
}
