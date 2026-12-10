import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { TituloForm } from "@/components/titulo-form";
import { AvisoGravacao } from "@/components/aviso-gravacao";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { entidadesDoUsuario } from "@/server/entidades";
import { listarCentros, listarNaturezas, listarParceiros } from "@/server/cadastros";
import { gravacaoLiberada } from "@/server/finance/titulos";

export const metadata = { title: "Novo título" };

export default async function NovoTitulo({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const u = await exigirArea("financeiro", "editar");
  if (!permite(u.perfil, "fin.titulos", "incluir")) notFound();
  const tipo = (await searchParams).tipo === "receber" ? "receber" : "pagar";
  const pagar = tipo === "pagar";
  const [entidades, parceiros, naturezas, centros] = await Promise.all([
    entidadesDoUsuario(u), listarParceiros(u, { papel: null }), listarNaturezas(u), listarCentros(u),
  ]);
  return (
    <>
      <PageHead titulo={pagar ? "Nova conta a pagar" : "Nova conta a receber"} kicker="Título financeiro com parcelas">
        <Link className="btn btn-ghost" href={pagar ? "/financeiro/contas-a-pagar" : "/financeiro/contas-a-receber"}>Voltar</Link>
      </PageHead>
      <AvisoGravacao />
      {!gravacaoLiberada() ? null : entidades.length === 0 ? (
        <p className="alert alert-error">Seu usuário não está vinculado a nenhuma entidade. Peça ao administrador para liberar o acesso.</p>
      ) : (
        <TituloForm
          tipo={tipo} chave={randomUUID()} hoje={hojeBR().iso} entidadePadrao={entidades[0].id}
          opcoes={{
            entidades: entidades.map((e) => ({ id: e.id, nome: e.nome, curto: e.nome_curto })),
            parceiros: parceiros.map((p) => ({ id: p.id, nome: p.nome_fantasia ? `${p.nome} (${p.nome_fantasia})` : p.nome })),
            naturezas: naturezas.filter((n) => n.tipo === (pagar ? "despesa" : "receita")).map((n) => ({ id: n.id, nome: n.nome })),
            centros: centros.map((c) => ({ id: c.id, nome: c.nome })),
          }}
        />
      )}
    </>
  );
}
