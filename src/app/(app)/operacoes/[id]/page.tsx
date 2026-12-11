import { ViagemPartida } from "@/components/viagem-partida";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHead } from "@/components/ui";
import { RotinaForm } from "@/components/rotina-form";
import { LinkEscalacao } from "@/components/link-escalacao";
import { exigirLogin } from "@/server/auth";
import { escalaInterna, operacao } from "@/server/futebol/operacao";
import { operarJogo } from "@/server/actions/operacao-jogo";
import { frentes, marcos } from "@/lib/futebol/operacao";
import { data } from "@/lib/format";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params,
    u = await exigirLogin(),
    op = await operacao(u, id);
  if (!op) notFound();
  const escala = await escalaInterna(u, id),
    { j, tarefas } = op;
  const pendentes = tarefas.filter(
    (t) => !["Concluída", "Dispensada"].includes(t.situacao),
  );
  function prazo(m: number) {
    if (!j.horario) return marcos[m][0];
    const instante = new Date(
      Date.parse(j.dia + "T" + j.horario + ":00-03:00") +
        marcos[m][1] * 3600000,
    );
    return (
      marcos[m][0] +
      " · " +
      instante.toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    );
  }
  return (
    <>
      <PageHead
        titulo={j.equipe + " x " + j.adversario}
        kicker={[
          "Operação da partida",
          data(j.dia),
          j.horario,
          j.competicao,
          j.local,
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        <Link href="/operacoes" className="btn btn-ghost">
          Outras partidas
        </Link>
      </PageHead>
      <ViagemPartida u={u} id={id} />
      <h2>Checklist operacional</h2>
      <p>
        {pendentes.length} pendências de {tarefas.length} tarefas visíveis
      </p>
      {Object.entries(frentes).map(([k, fr]) => {
        const ts = tarefas.filter((t) => t.setor === k);
        if (!ts.length) return null;
        return (
          <details
            key={k}
            className="card"
            style={{ marginBlock: 10, padding: 14 }}
          >
            <summary>
              <strong>{fr.nome}</strong> ·{" "}
              {
                ts.filter((t) =>
                  ["Concluída", "Dispensada"].includes(t.situacao),
                ).length
              }
              /{ts.length}
            </summary>
            {ts.map((t) => (
              <section key={t.chave}>
                <h3>{t.titulo}</h3>
                <p>{prazo(t.marco)}</p>
                <RotinaForm
                  action={operarJogo.bind(null, id, "tarefa")}
                  botao="Salvar tarefa"
                >
                  <input type="hidden" name="versao" value={t.versao} />
                  <input type="hidden" name="chave" value={t.chave} />
                  <label>
                    Responsável
                    <input
                      name="responsavel"
                      defaultValue={t.responsavel}
                      required
                      maxLength={120}
                    />
                  </label>
                  <label>
                    Situação
                    <select name="situacao" defaultValue={t.situacao}>
                      {[
                        "Pendente",
                        "Em andamento",
                        "Concluída",
                        "Dispensada",
                      ].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Confirmação ou pendência
                    <textarea
                      name="observacao"
                      maxLength={1000}
                      defaultValue={t.observacao}
                    />
                  </label>
                </RotinaForm>
              </section>
            ))}
          </details>
        );
      })}
      {escala && (
        <section>
          <h2>Escalação</h2>
          <p>
            {escala.escala?.publicado ? "Oficial liberada" : "Rascunho interno"}{" "}
            · Versão {escala.escala?.versao ?? 0}
          </p>
          <details className="card" style={{ padding: 14 }}>
            <summary>Preparar titulares e reservas</summary>
            <RotinaForm
              action={operarJogo.bind(null, id, "salvar")}
              botao="Salvar versão interna"
            >
              <input
                type="hidden"
                name="versao"
                value={escala.escala?.versao ?? 0}
              />
              {escala.escala?.publicado && (
                <p>
                  Salvar uma correção encerra o acesso aos links da versão
                  anterior. Libere novamente após conferir.
                </p>
              )}
              <div className="table-wrap" style={{ width: "100%" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Atleta</th>
                      <th>Relação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {escala.atletas.map((a) => (
                      <tr key={a.id}>
                        <td>{a.nome}</td>
                        <td>
                          <select
                            aria-label={"Relação de " + a.nome}
                            name={"atleta_" + a.id}
                            defaultValue={
                              escala.escala?.elenco.find((x) => x.id === a.id)
                                ?.papel ?? ""
                            }
                          >
                            <option value="">Fora da relação</option>
                            <option>Titular</option>
                            <option>Reserva</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <label>
                Capitão
                <select
                  name="capitao"
                  defaultValue={
                    escala.escala?.elenco.find((a) => a.capitao)?.id ?? ""
                  }
                >
                  <option value="">Escolher</option>
                  {escala.atletas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Liberar a partir de (Brasília)
                <input
                  required
                  type="datetime-local"
                  name="liberar"
                  defaultValue={escala.escala?.liberar ?? ""}
                />
              </label>
            </RotinaForm>
          </details>
          {escala.escala && (
            <>
              <p>
                {escala.escala.elenco
                  .map(
                    (a) => a.nome + (a.capitao ? " (C)" : "") + " · " + a.papel,
                  )
                  .join(" / ")}
              </p>
              {escala.escala.publicado ? (
                <ul>
                  {escala.destinos.map((d) => (
                    <LinkEscalacao key={d.token} {...d} />
                  ))}
                </ul>
              ) : (
                <RotinaForm
                  botao="Autorizar divulgação"
                  action={operarJogo.bind(null, id, "publicar")}
                >
                  <input
                    type="hidden"
                    name="versao"
                    value={escala.escala.versao}
                  />
                  <label>
                    Destinatários (um por linha)
                    <textarea name="contatos" required maxLength={4000} />
                  </label>
                  <p>
                    Disponível a partir de{" "}
                    {escala.escala.liberar.replace("T", " ")}. Cada destinatário
                    recebe um link compartilhável.
                  </p>
                </RotinaForm>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
