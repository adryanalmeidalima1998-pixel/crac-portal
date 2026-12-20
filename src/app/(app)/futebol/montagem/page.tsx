import { Proposta } from "@/components/custo-goiano";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NovaMontagem } from "@/components/montagem-editor";
import { PageHead, Vazio } from "@/components/ui";
import { moeda } from "@/lib/format";
import { exigirLogin } from "@/server/auth";
import { listarTemporadas, temporadaAtual } from "@/server/configuracao";
import {
  listarMontagens,
  podeEditarMontagem,
  podeVerMontagem,
} from "@/server/futebol/montagem";

export const metadata = { title: "Montagem do elenco" };

/** Cenários de custo do elenco por posição (estimativa, sem nomes). Executivo monta; presidência consulta. */
export default async function Montagens() {
  const u = await exigirLogin();
  if (!podeVerMontagem(u)) notFound();
  const [ms, ts, atual] = await Promise.all([
    listarMontagens(u),
    listarTemporadas(),
    temporadaAtual(),
  ]);
  const editar = podeEditarMontagem(u);
  return (
    <>
      <PageHead
        titulo="Montagem do elenco"
        kicker="Estimativa do custo mensal do elenco por posição"
      />
      <div className="toolbar">
        <Link href="/processos?tipo=cenario">Planejar cenário</Link>
        <Link href="/processos?tipo=proposta">Propostas e reservas</Link>
      </div>
      <details className="card" style={{ marginBottom: 16 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>
          Simular proposta com encargos
        </summary>
        <Proposta />
      </details>
      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <div className="stack">
          {ms.length ? (
            ms.map((m) => (
              <Link
                key={m.id}
                href={`/futebol/montagem/${m.id}`}
                className="card"
                style={{ display: "block", opacity: m.arquivado ? 0.6 : 1 }}
              >
                <div className="card-head">
                  <h2>{m.nome}</h2>
                  <span className="card-note">
                    Temporada {m.temporada}
                    {m.arquivado ? " · arquivado" : ""}
                  </span>
                </div>
                <div className="toolbar" style={{ gap: 18 }}>
                  <span>
                    <span className="small muted">Por mês</span>
                    <br />
                    <b style={{ fontSize: 20 }}>{moeda(m.resumo.total)}</b>
                  </span>
                  <span>
                    <span className="small muted">Vagas</span>
                    <br />
                    <b>{m.resumo.atletas}</b>
                  </span>
                  <span>
                    <span className="small muted">Média</span>
                    <br />
                    <b>{moeda(m.resumo.media)}</b>
                  </span>
                  {m.meses ? (
                    <span>
                      <span className="small muted">{m.meses} meses</span>
                      <br />
                      <b>{moeda(m.resumo.total * m.meses)}</b>
                    </span>
                  ) : null}
                </div>
                <p className="small muted" style={{ marginTop: 8 }}>
                  Atualizado em {m.atualizado_em}
                  {m.atualizado_por ? ` por ${m.atualizado_por}` : ""}
                </p>
              </Link>
            ))
          ) : (
            <Vazio titulo="Nenhum cenário">
              Crie o primeiro cenário de montagem do elenco.
            </Vazio>
          )}
        </div>
        {editar && (
          <div className="card">
            <div className="card-head">
              <h2>Novo cenário</h2>
              <span className="card-note">
                Para comparar alternativas sem mexer no atual
              </span>
            </div>
            <NovaMontagem
              cenarios={ms
                .filter((m) => !m.arquivado)
                .map((m) => ({ id: m.id, nome: m.nome }))}
              temporadaPadrao={atual}
              temporadas={ts.map((t) => t.ano).sort()}
            />
          </div>
        )}
      </div>
    </>
  );
}
