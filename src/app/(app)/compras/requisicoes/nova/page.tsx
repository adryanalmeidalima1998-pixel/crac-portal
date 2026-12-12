import { PrefillRequisicao } from "@/lib/assistente/parametros";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { RequisicaoForm } from "@/components/requisicao-form";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { opcoesRequisicao } from "@/server/compras/opcoes";
import { manutencaoParaRequisicao } from "@/server/patrimonio/manutencoes";

export const metadata = { title: "Nova requisição de compra" };
export default async function Nova({ searchParams }: { searchParams: Promise<{ manutencao?: string; produto?:string; quantidade?:string; unidade?:string; finalidade?:string }> }) {
  const u = await exigirArea("compras");
  if (!permite(u.perfil, "cmp.requisicoes", "solicitar")) notFound();
  const opcoes = await opcoesRequisicao(u);
  const sp = await searchParams;
  const manutencao = sp.manutencao ? await manutencaoParaRequisicao(u, sp.manutencao).catch(() => null) : null;
  const parsed=PrefillRequisicao.safeParse({produto:sp.produto,quantidade:sp.quantidade,unidade:sp.unidade,finalidade:sp.finalidade});
  return (
    <>
      <PageHead titulo="Nova requisição" kicker="Pedido de compra ou de material do almoxarifado" />
      {opcoes.entidades.length === 0
        ? <p className="alert alert-error">Seu usuário não está vinculado a nenhuma entidade. Peça ao administrador.</p>
        : <RequisicaoForm chave={randomUUID()} hoje={hojeBR().iso} opcoes={opcoes} inicial={null} manutencao={manutencao} sugestao={!manutencao&&parsed.success?parsed.data:undefined} />}
    </>
  );
}
