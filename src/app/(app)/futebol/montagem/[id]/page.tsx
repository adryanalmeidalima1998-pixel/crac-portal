import Link from "next/link";
import { notFound } from "next/navigation";
import { ArquivarMontagem, MontagemEditor } from "@/components/montagem-editor";
import { PageHead } from "@/components/ui";
import { exigirLogin } from "@/server/auth";
import { listarTemporadas } from "@/server/configuracao";
import { obterMontagem, podeEditarMontagem, podeVerMontagem } from "@/server/futebol/montagem";

export const metadata = { title: "Montagem do elenco" };

export default async function MontagemPagina({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirLogin();
  if (!podeVerMontagem(u)) notFound();
  const m = await obterMontagem(u, (await params).id);
  if (!m) notFound();
  const editar = podeEditarMontagem(u) && !m.arquivado;
  const ts = (await listarTemporadas()).map((t) => t.ano);
  return (
    <>
      <PageHead titulo={m.nome} kicker={`Montagem do elenco · temporada ${m.temporada} · atualizado em ${m.atualizado_em}${m.atualizado_por ? ` por ${m.atualizado_por}` : ""}`}>
        <Link className="btn btn-ghost" href="/futebol/montagem">Cenários</Link>
        <a className="btn" href={`/api/futebol/montagem/${m.id}/pdf`} target="_blank" rel="noopener">Gerar PDF</a>
        {podeEditarMontagem(u) && <ArquivarMontagem id={m.id} arquivado={m.arquivado} />}
      </PageHead>
      {m.arquivado && <p className="alert alert-info" style={{ marginBottom: 12 }}>Cenário arquivado: só leitura. Reabra para editar.</p>}
      <MontagemEditor dados={{ id: m.id, versao: m.versao, nome: m.nome, temporada: m.temporada, meses: m.meses, observacao: m.observacao, vagas: m.vagas }} podeEditar={editar} temporadas={ts} />
    </>
  );
}
