import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormFis, PreviaForm } from "@/components/fisiologia-forms";
import { data } from "@/lib/format";
import { exigirArea } from "@/server/auth";
import { elencoAtivo, ErroFis, podeFis } from "@/server/fisiologia/comum";
import { obterPreviaPlanilha } from "@/server/fisiologia/bemestar";

export const metadata = { title: "Prévia da planilha" };

export default async function PreviaPlanilha({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("fisiologia", "editar");
  if (!podeFis(u, "importar")) notFound();
  const { id } = await params;
  const p = await obterPreviaPlanilha(u, id).catch((e) => { if (e instanceof ErroFis) notFound(); throw e; });
  if (p.imp.status === "confirmada") redirect("/fisiologia/bem-estar?ok=ja");
  if (p.imp.status !== "previa") notFound();
  const atletas = await elencoAtivo(u);
  const [ini, fim] = p.periodo.split(" a ");
  return (
    <>
      <PageHead titulo="Prévia da planilha de bem-estar" kicker={`${p.imp.arquivo ?? "arquivo"} · ${p.momento === "pos" ? "pós-treino (PSE)" : "pré-treino"} · ${data(ini)} a ${data(fim)}`}>
        <Link className="btn btn-ghost" href="/fisiologia/bem-estar">Voltar</Link>
      </PageHead>
      <div className="card stack">
        <p className="small">{p.respostas} respostas de {p.nomes.length} atletas{p.ignoradas ? `; ${p.ignoradas} linha(s) sem data ou atleta foram ignoradas` : ""}. Resposta repetida do mesmo atleta, dia e momento atualiza a anterior.</p>
        <PreviaForm id={id} acao="confirmar_planilha" rotulo="Gravar respostas" atletas={atletas}
          linhas={p.nomes.map((n) => ({ nome: n.nome, detalhe: `${n.respostas} resposta(s)`, atleta_id: n.atleta_id, como: n.como }))} />
      </div>
      <FormFis campos={{ acao: "descartar", id, tipo: "bem_estar" }} rotulo="Descartar prévia" perigo inline />
    </>
  );
}
