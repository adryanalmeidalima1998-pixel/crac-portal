import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { BemForm } from "@/components/patrimonio-forms";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { obterBem } from "@/server/patrimonio/bens";
import { opcoesImovel } from "@/server/patrimonio/imoveis";

export const metadata = { title: "Editar bem" };
export default async function EditarBem({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("patrimonio", "editar");
  if (!permite(u.perfil, "pat.patrimonio", "cadastrar")) notFound();
  const b = await obterBem(u, (await params).id);
  if (!b || b.situacao === "baixado") notFound();
  const op = await opcoesImovel(u);
  return (
    <>
      <PageHead titulo={`Editar ${b.codigo}`} kicker={b.descricao}><Link className="btn btn-ghost" href={`/patrimonio/bens/${b.id}`}>Voltar</Link></PageHead>
      <BemForm chave={randomUUID()} local={b.local} opcoes={{ entidades: op.entidades, locais: [], usuarios: op.usuarios }} inicial={{
        id: b.id, entidade_id: b.entidade_id, descricao: b.descricao, categoria: b.categoria, plaqueta: b.plaqueta, marca: b.marca, modelo: b.modelo, numero_serie: b.numero_serie,
        imovel_id: b.imovel_id, responsavel_id: b.responsavel_id, data_aquisicao: b.data_aquisicao, valor_aquisicao: b.valor_aquisicao, situacao: b.situacao, observacoes: b.observacoes,
      }} />
    </>
  );
}
