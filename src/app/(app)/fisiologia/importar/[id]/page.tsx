import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormFis, PreviaForm } from "@/components/fisiologia-forms";
import { data } from "@/lib/format";
import { formatar } from "@/lib/fisiologia/regras";
import { exigirArea } from "@/server/auth";
import { elencoAtivo, ErroFis, podeFis } from "@/server/fisiologia/comum";
import { obterPreviaGps } from "@/server/fisiologia/gps";

export const metadata = { title: "Prévia da importação" };

export default async function PreviaGps({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirArea("fisiologia", "editar");
  if (!podeFis(u, "importar")) notFound();
  const { id } = await params;
  const p = await obterPreviaGps(u, id).catch((e) => { if (e instanceof ErroFis) notFound(); throw e; });
  if (p.imp.status === "confirmada" && p.imp.sessao_id) redirect(`/fisiologia/sessoes/${p.imp.sessao_id}`);
  if (p.imp.status !== "previa") notFound();
  const atletas = await elencoAtivo(u);
  const sem = p.linhas.filter((l) => !l.atleta_id).length;
  return (
    <>
      <PageHead titulo="Prévia da importação" kicker={`${p.imp.arquivo ?? "arquivo"} · ${p.imp.equipe} · ${data(p.imp.data)} · ${p.imp.tipo}, ${p.imp.periodo}`}>
        <Link className="btn btn-ghost" href="/fisiologia/importar">Voltar</Link>
      </PageHead>
      <div className="card stack">
        <p className="small">Formato {p.formato === "EN" ? "Catapult (inglês)" : "modelo em português"}{p.goleiros ? ", relatório de goleiros" : ""}. {p.linhas.length} atletas no arquivo{p.blocos.length ? `, ${p.blocos.length} blocos (${p.blocos.join(", ")})` : ""}.
          {sem ? <strong> {sem} nome(s) sem correspondência no elenco.</strong> : " Todos os nomes têm correspondência."}</p>
        <PreviaForm id={id} acao="confirmar_gps" rotulo="Confirmar importação"
          linhas={p.linhas.map((l) => ({ nome: l.nome, detalhe: `${l.posicao || "sem posição"} · ${formatar(l.distancia, "m")}`, atleta_id: l.atleta_id, como: l.como }))}
          atletas={atletas}
          extra={(p.sessoes.length > 0 || p.jogos.length > 0) ? (
            <label>Ligar à programação do dia
              <select name={p.sessoes.length ? "fut_sessao_id" : "fut_jogo_id"} defaultValue={(p.sessoes[0] ?? p.jogos[0])?.id}>
                <option value="">Não ligar</option>
                {p.sessoes.map((s) => <option key={s.id} value={s.id}>Treino {s.rotulo}</option>)}
                {!p.sessoes.length && p.jogos.map((j) => <option key={j.id} value={j.id}>Jogo {j.rotulo}</option>)}
              </select>
            </label>) : undefined} />
        <p className="small muted">Nomes ligados à mão ou por aproximação ficam salvos: na próxima importação o portal reconhece sozinho.</p>
      </div>
      <FormFis campos={{ acao: "descartar", id, tipo: "gps" }} rotulo="Descartar prévia" perigo inline />
    </>
  );
}
