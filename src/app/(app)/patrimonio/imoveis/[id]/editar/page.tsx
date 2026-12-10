import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ImovelForm } from "@/components/patrimonio-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { obterImovel, opcoesImovel } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Editar imóvel" };
export default async function EditarImovel({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("patrimonio", "editar");
  if (!permite(u.perfil, "pat.patrimonio", "cadastrar")) notFound();
  const i = await obterImovel(u, (await params).id);
  if (!i) notFound();
  const op = await opcoesImovel(u);
  return (
    <>
      <PageHead titulo={`Editar ${i.nome}`} kicker={i.codigo}><Link className="btn btn-ghost" href={`/patrimonio/imoveis/${i.id}`}>Voltar</Link></PageHead>
      <ImovelForm chave={randomUUID()} opcoes={op} inicial={{
        id: i.id, entidade_id: i.entidade_id, imovel_pai_id: i.imovel_pai_id, nome: i.nome, categoria: i.categoria, tipo_vinculo: i.tipo_vinculo, proprietario_id: i.proprietario_id,
        responsavel_id: i.responsavel_id, endereco: i.endereco, cidade: i.cidade, uf: i.uf, cep: i.cep, matricula: i.matricula, area_m2: i.area_m2, situacao: i.situacao, observacoes: i.observacoes,
      }} />
    </>
  );
}
