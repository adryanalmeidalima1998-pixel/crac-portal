import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { competencia, ficha, linhasParaVincular } from "@/server/perfil-atleta";
import { podeFut } from "@/server/futebol/elenco";
import { data } from "@/lib/format";
import { RotinaForm } from "@/components/rotina-form";
import { salvarPerfil } from "@/server/actions/perfil-atleta";
import "../perfil.css";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mes?: string }>;
}) {
  const id = Number((await params).id),
    mes = competencia((await searchParams).mes),
    u = await exigirLogin();
  if (!mes) notFound();
  const r = await ficha(u, id, mes);
  if (!r) notFound();
  const { a, secoes, jogos, graficos } = r;
  const salvar = salvarPerfil.bind(null, id, mes);
  const linhas = await linhasParaVincular(u, id, mes);
  const destaques = secoes
    .flatMap((s) => s.campos)
    .filter(([k]) =>
      [
        "Minutos registrados",
        "Remuneração da folha",
        "Remuneração por minuto",
        "Jogos disputados",
        "Sessões com GPS",
      ].includes(k),
    );
  return (
    <>
      <p>
        <Link href="/atletas">← Atletas do clube</Link>
      </p>
      <header className="at-topo">
        <div>
          <small>
            {a.equipe} · {a.ativo ? "Ativo" : "Inativo"}
          </small>
          <h1>{a.nome}</h1>
          <span>
            {[a.posicao, a.numero != null ? "Camisa " + a.numero : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <div className="at-acoes">
          <form className="at-acoes">
            <label>
              Competência
              <input type="month" name="mes" required defaultValue={mes} />
            </label>
            <button className="btn">Aplicar</button>
          </form>
          <a className="btn" href={"/api/pdf/atletas/" + id + "?mes=" + mes}>
            Baixar PDF
          </a>
        </div>
      </header>
      {destaques.length > 0 && (
        <div className="at-metricas">
          {destaques.map(([k, v]) => (
            <div className="card at-metrica" key={k}>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
      )}
      {graficos.length > 0 && (
        <div className="at-secoes">
          {graficos.map((g) => {
            const max = Math.max(1, ...g.pontos.map((p) => p.valor));
            return (
              <section className="card at-painel" key={g.titulo}>
                <h2>{g.titulo}</h2>
                <ul className="at-barras">
                  {g.pontos.map((p, i) => (
                    <li key={i}>
                      <span>{p.rotulo}</span>
                      <span className="at-trilho" aria-hidden>
                        <i style={{ width: (p.valor / max) * 100 + "%" }} />
                      </span>
                      <strong>
                        {p.valor.toLocaleString("pt-BR")} {g.unidade}
                      </strong>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <div className="at-secoes">
        {secoes.map((s) => (
          <section className="card at-painel" key={s.titulo}>
            <h2>{s.titulo}</h2>
            {s.campos.length ? (
              <dl>
                {s.campos.map(([k, v], i) => (
                  <div key={i}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>Sem registros no período.</p>
            )}
          </section>
        ))}
      </div>
      {secoes.some((s) => s.titulo.startsWith("Remuneração")) && (
        <p className="small muted">
          Os custos usam a remuneração da competência, com os benefícios já
          incluídos conforme a folha. Os índices por jogo e minuto exigem a
          participação conferida em todas as partidas realizadas da equipe
          durante o vínculo no mês.
        </p>
      )}
      {linhas.length > 0 && (
        <details className="card at-painel">
          <summary>Conciliar atleta com a folha de {mes}</summary>
          <RotinaForm action={salvar} botao="Confirmar vínculo">
            <input type="hidden" name="acao" value="folha" />
            <label>
              Linha da folha
              <select name="linha" required defaultValue="">
                <option value="" disabled>
                  Selecione a pessoa na folha
                </option>
                {linhas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                    {l.atual ? " · vinculada" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" name="remover" /> Remover vínculo
              selecionado
            </label>
          </RotinaForm>
        </details>
      )}
      {jogos.length > 0 && (
        <section className="card at-painel">
          <h2>Partida a partida</h2>
          {jogos.map((j) => (
            <details key={j.id}>
              <summary>
                {data(j.dia)} · {j.adversario} · {j.situacao ?? "A conferir"}
                {j.minutos !== null ? " · " + j.minutos + " min" : ""}
              </summary>
              <p>
                Gols {j.gols ?? "—"} · Assistências {j.assistencias ?? "—"}
              </p>
              {podeFut(u, "programar") && (
                <RotinaForm action={salvar} botao="Confirmar participação">
                  <input type="hidden" name="acao" value="jogo" />
                  <input type="hidden" name="jogo" value={j.id} />
                  <input type="hidden" name="versao" value={j.versao} />
                  <label>
                    Participação
                    <select
                      name="situacao"
                      required
                      defaultValue={j.situacao ?? ""}
                    >
                      <option value="" disabled>
                        Selecionar
                      </option>
                      {["Titular", "Entrou", "Banco", "Fora da relação"].map(
                        (s) => (
                          <option key={s}>{s}</option>
                        ),
                      )}
                    </select>
                  </label>
                  {(["minutos", "gols", "assistencias"] as const).map(
                    (k, i) => (
                      <label key={k}>
                        {["Minutos", "Gols", "Assistências"][i]}
                        <input
                          type="number"
                          min={0}
                          max={i === 0 ? 180 : 99}
                          name={k}
                          required
                          defaultValue={j[k] ?? (i === 0 ? "" : 0)}
                        />
                      </label>
                    ),
                  )}
                </RotinaForm>
              )}
            </details>
          ))}
        </section>
      )}
      {podeFut(u, "ver") && (
        <p>
          <Link href={"/futebol/atletas/" + id}>
            Ver histórico de equipes e movimentações
          </Link>
        </p>
      )}
    </>
  );
}
