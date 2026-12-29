import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirArea } from "@/server/auth";
import {
  painel,
  individual,
  producao,
  Restricao,
} from "@/server/nutricao/semana";
import { dias, refeicoes } from "@/lib/nutricao/semana";
import { PageHead } from "@/components/ui";
import { data } from "@/lib/format";
import { Porcao, Documento } from "@/components/referencia-nutricional";
import { Importador } from "./importador";
import { entrega } from "./acoes";
import s from "./semana.module.css";
export const metadata = { title: "Refeições do elenco" };
export default async function Semana({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; falha?: string }>;
}) {
  const u = await exigirArea("nutricao"),
    sp = await searchParams;
  const d = await painel(u).catch((e) => {
    if (e instanceof Restricao) notFound();
    throw e;
  });
  const hoje = (new Date(d.dia + "T12:00Z").getUTCDay() + 6) % 7;
  const dia = sp.dia && /^[0-6]$/.test(sp.dia) ? +sp.dia : hoje;
  const { semana } = d;
  const planos = d.linhas.filter((a) => a.pratos);
  return (
    <div className="stack">
      <PageHead
        titulo="Refeições do elenco"
        kicker={"Profissional · " + data(d.dia)}
      >
        {individual(u) && (
          <Link className="btn btn-ghost" href="/nutricao/atletas">
            Acompanhamento
          </Link>
        )}
        {producao(u) && (
          <Link className="btn btn-ghost" href="/nutricao/cozinha">
            Produção
          </Link>
        )}
        {producao(u) && <Link className="btn btn-primary" href="/nutricao/previsao">Calcular insumos</Link>}
      </PageHead>
      {sp.falha && (
        <p role="alert">
          Não foi possível registrar a entrega. Confira a data e o plano ativo.
        </p>
      )}
      {semana ? (
        <section className="card stack">
          <div className="card-head">
            <h2>Cardápio semanal · {semana.temporada}</h2>
            <Documento tipo="menu_pdf">PDF coletivo para o quadro</Documento>
          </div>
          <p className="small muted">
            Recebido em {data(semana.recebido)}. Consulte as substituições no
            PDF. Confirme alterações de preparo com a Nutrição.
          </p>
          <nav aria-label="Dia do cardápio" className={s.dias}>
            {dias.map((x, i) => (
              <Link
                key={x}
                href={"?dia=" + i}
                aria-current={i === dia ? "page" : undefined}
              >
                {x}
                {i === hoje ? " · hoje" : ""}
              </Link>
            ))}
          </nav>
          {semana.dias[dia].map((v, i) => (
            <div key={i} className={s.linha}>
              <strong>
                {semana.horas[i]} · {refeicoes[i]}
              </strong>
              <p>{v}</p>
            </div>
          ))}
        </section>
      ) : (
        <p>Nenhuma semana de referência publicada.</p>
      )}
      {individual(u) && (
        <section className="card stack">
          <div className="card-head">
            <h2>Consultas sugeridas · {d.consultas.length}</h2>
            {d.fisio && (
              <Documento tipo="pro_fisio">
                Fisioterapia · {data(d.fisio)} · PDF coletivo
              </Documento>
            )}
          </div>
          <div className={s.lista}>
            {d.consultas.map((a) => (
              <Link key={a.id} href={"/nutricao/atletas/" + a.id}>
                {d.linhas.find((x) => x.id === a.id)?.nome}
                <small>
                  {data(a.dia)} ·{" "}
                  {planos.some((x) => x.id === a.id)
                    ? "Porções disponíveis"
                    : "Sem porções publicadas"}
                </small>
              </Link>
            ))}
          </div>
        </section>
      )}
      {!!planos.length && (
        <section className="card stack">
          <div className="card-head">
            <h2>Porções de hoje · {data(d.dia)}</h2>
            <strong>
              {d.servidos.length} de {planos.length * 5} servidas
            </strong>
          </div>
          <p className="small muted">
            Uso interno da equipe. Confira o horário de cada atleta. A entrega
            registra o serviço do prato e mantém o estoque sob controle da
            produção.
          </p>
          {refeicoes.map((x, i) => (
            <details className={s.bloco} key={i}>
              <summary>
                {x} ·{" "}
                {
                  planos.filter((a) =>
                    d.servidos.includes(a.plano + ":" + d.dia + ":" + i),
                  ).length
                }
                /{planos.length}
              </summary>
              <div className={s.lista}>
                {planos.map((a) => {
                  const p = a.pratos![i],
                    chave = a.plano + ":" + d.dia + ":" + i,
                    ok = d.servidos.includes(chave);
                  return (
                    <article key={a.id}>
                      <h3>
                        {a.nome} · {p.hora}
                      </h3>
                      <Porcao p={p} />
                      {producao(u) && (
                        <form action={entrega}>
                          <input type="hidden" name="chave" value={chave} />
                          <button
                            className={
                              "btn btn-sm " + (ok ? "btn-ghost" : "btn-primary")
                            }
                            name="operacao"
                            value={ok ? "reabrir" : "servir"}
                          >
                            {ok ? "Servida · desfazer" : "Marcar como servida"}
                          </button>
                        </form>
                      )}
                    </article>
                  );
                })}
              </div>
            </details>
          ))}
        </section>
      )}
      {u.perfil === "admin" && <Importador />}
    </div>
  );
}
