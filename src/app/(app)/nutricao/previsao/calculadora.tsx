"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import type { previsao } from "@/server/nutricao/previsao";
import {
  prever,
  sugestoes,
  quantidade,
  unidade,
  type Opcoes,
} from "@/lib/nutricao/previsao";
import { refeicoes } from "@/lib/nutricao/semana";
import { data } from "@/lib/format";
import { requisitar, salvar } from "./acoes";
import s from "./previsao.module.css";
const num = (x: number) =>
  x.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const norm = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export function Calculadora({
  d,
  hoje,
  chave,
  editar,
}: {
  d: Awaited<ReturnType<typeof previsao>>;
  hoje: string;
  chave: string;
  editar: boolean;
}) {
  const dias = d.dias.length,
    inicio = d.dias[0].data;
  const planos = [
    ...new Map(
      d.dias.flatMap((x) => x.planos.map((a) => [a.id, a.nome] as const)),
    ).entries(),
  ];
  const [pessoas, P] = useState<number[]>(() => refeicoes.map(() => d.pessoas)),
    [ausentes, A] = useState<number[]>([]),
    [ajustes, J] = useState<Opcoes["ajustes"]>(d.ajustes);
  const [busca, B] = useState(""),
    [aba, T] = useState("preparo"),
    [msg, M] = useState(""),
    [busy, start] = useTransition();
  const [periodo, D] = useState({ inicio, duracao: dias });
  const mudou = periodo.inicio !== inicio || periodo.duracao !== dias;
  const opcoes = { pessoas, ausentes, ajustes };
  const min = Math.max(
    ...d.dias.map(
      (x) => x.planos.filter((a) => !ausentes.includes(a.id)).length,
    ),
  );
  const invalido = pessoas.some(
    (n) => n > 5000 || n < 0 || !Number.isInteger(n) || (n > 0 && n < min),
  );
  const calc = prever(invalido ? [] : d.dias, opcoes);
  const { itens, compras } = sugestoes(calc.linhas, d.catalogo, opcoes);
  const faltas = compras.filter((f) => f.comprar > 0),
    pendentes = itens.filter((l) => l.motivo);
  const atualizar = (nome: string, v: Opcoes["ajustes"][string]) => {
    J({ ...ajustes, [nome]: { ...ajustes[nome], ...v } });
    M("");
  };
  const lista = itens.filter(
    (l) =>
      (aba !== "revisar" || l.motivo) && norm(l.nome).includes(norm(busca)),
  );
  const periodoTxt = data(inicio) + " a " + data(d.fim);
  const resumo = [
    "CRAC · Cozinha · " + periodoTxt,
    calc.refeicoes + " refeições previstas",
    "Pessoas por dia · " +
      refeicoes.map((r, i) => r + " " + pessoas[i]).join(" · "),
    "Conferir receitas compostas, rendimentos e perdas.",
    "Preparo estimado · total e média diária",
    ...itens.map(
      (l) =>
        l.nome +
        " — " +
        (l.coletivas && !l.porcao
          ? "porção pendente"
          : quantidade(l.total, l.unidade) +
            " · " +
            quantidade(l.total / dias, l.unidade) +
            "/dia") +
        (l.motivo ? " · " + l.motivo : ""),
    ),
    ...calc.avisos.map((x) => "Conferir " + x),
    ...(d.locais && faltas.length
      ? [
          "Faltas dos itens vinculados",
          ...faltas.map(
            (f) =>
              f.item.descricao + " — " + num(f.comprar) + " " + f.item.unidade,
          ),
        ]
      : []),
  ].join("\n");
  return (
    <div className={s.wrap}>
      <form className={"card " + s.datas}>
        <label>
          A partir de
          <input
            type="date"
            name="inicio"
            value={periodo.inicio}
            required
            min={hoje}
            onChange={(e) => D({ ...periodo, inicio: e.target.value })}
          />
        </label>
        <label>
          Período
          <select
            name="duracao"
            value={periodo.duracao}
            onChange={(e) => D({ ...periodo, duracao: +e.target.value })}
          >
            {Array.from({ length: 7 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} {i ? "dias" : "dia"}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-dark">
          {mudou ? "Aplicar período" : "Atualizar saldos"}
        </button>
        <span className="small muted">
          Ao aplicar, os ajustes não salvos serão descartados.
        </span>
      </form>
      {mudou ? (
        <p role="status">Aplique o novo período para recalcular.</p>
      ) : (
        <>
          <div className={s.grid}>
            <aside className={"card " + s.lateral}>
              <h2>Presença por refeição</h2>
              <p className="small muted">
                Começamos com {d.pessoas} atletas ativos. Ajuste o total diário,
                incluindo convidados e planos individuais. Use zero para pular
                uma refeição.
              </p>
              {refeicoes.map((x, i) => (
                <label className={s.linha} key={x}>
                  {x}
                  <input
                    aria-label={x}
                    type="number"
                    min={0}
                    max={5000}
                    value={pessoas[i]}
                    onChange={(e) => {
                      P(
                        pessoas.map((n, k) =>
                          k === i ? Number(e.target.value) : n,
                        ),
                      );
                      M("");
                    }}
                  />
                </label>
              ))}
              {planos.length > 0 && (
                <details>
                  <summary>
                    Planos individuais · {planos.length - ausentes.length}
                  </summary>
                  <p className="small muted">
                    Cada plano marcado substitui uma porção coletiva durante sua
                    vigência. Ao retirar um atleta ausente, reduza também o
                    total de pessoas.
                  </p>
                  {planos.map(([id, nome]) => (
                    <label className={s.check} key={id}>
                      <input
                        type="checkbox"
                        checked={!ausentes.includes(id)}
                        onChange={(e) => {
                          A(
                            e.target.checked
                              ? ausentes.filter((v) => v !== id)
                              : [...ausentes, id],
                          );
                          M("");
                        }}
                      />
                      {nome}
                    </label>
                  ))}
                </details>
              )}
              <details>
                <summary>Critérios da estimativa</summary>
                <p className="small">
                  Usamos a referência coletiva de 2027 por ocorrência de cada
                  alimento, com o ponto médio das faixas. A média divide o total
                  por {dias} {dias === 1 ? "dia" : "dias"}, inclusive os dias
                  sem o item. Confira os ingredientes sugeridos pelo texto do
                  cardápio, as receitas compostas, as substituições e as perdas.
                </p>
              </details>
              {editar && (
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={busy || invalido}
                  onClick={() => start(async () => M(await salvar(ajustes)))}
                >
                  Salvar porções e vínculos da equipe
                </button>
              )}
            </aside>
            <section className={s.corpo}>
              {invalido ? (
                <p className="card" role="alert">
                  Use um total inteiro de {min || 1} a 5.000 pessoas por
                  refeição ou zero. Confira os planos individuais marcados.
                </p>
              ) : !calc.refeicoes ? (
                <p className="card">
                  Informe o público de ao menos uma refeição.
                </p>
              ) : (
                <>
                  <div className={"card " + s.resumo}>
                    <div>
                      <h2>{periodoTxt}</h2>
                      <strong>{num(calc.refeicoes)} refeições</strong>
                      <p>
                        {calc.refeicoes - calc.especiais} coletivas ·{" "}
                        {calc.especiais} individuais
                      </p>
                    </div>
                    <button
                      className="btn btn-ghost"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(resumo);
                          M("Lista copiada sem nomes de atletas.");
                        } catch {
                          M(
                            "Use a opção Lista em texto para copiar manualmente.",
                          );
                        }
                      }}
                    >
                      Copiar lista
                    </button>
                  </div>
                  <div className={s.abas}>
                    {[
                      ["preparo", "Preparo", itens.length],
                      [
                        "revisar",
                        "Revisar",
                        pendentes.length + calc.avisos.length,
                      ],
                      [
                        "solicitar",
                        "Solicitar",
                        d.locais ? faltas.length : "–",
                      ],
                    ].map(([k, v, n]) => (
                      <button
                        key={k}
                        className={
                          "btn " + (aba === k ? "btn-dark" : "btn-ghost")
                        }
                        aria-pressed={aba === k}
                        onClick={() => {
                          T(String(k));
                          B("");
                          M("");
                        }}
                      >
                        {v} · {n}
                      </button>
                    ))}
                  </div>
                  {msg && (
                    <p className="card" role="status">
                      {msg}
                    </p>
                  )}
                  {aba !== "solicitar" ? (
                    <>
                      <input
                        type="search"
                        placeholder="Buscar alimento"
                        aria-label="Buscar alimento"
                        value={busca}
                        onChange={(e) => B(e.target.value)}
                      />
                      <p className="small muted">
                        Peso pronto para servir. Abra um alimento para ajustar a
                        porção coletiva e associar ao estoque.
                      </p>
                      {aba === "revisar" && !!calc.avisos.length && (
                        <div className="card">
                          <h3>Sem quantidade utilizável</h3>
                          <p>
                            Confira com a Nutrição. Estes itens ficaram fora da
                            soma.
                          </p>
                          {calc.avisos.map((x) => (
                            <p key={x}>{x}</p>
                          ))}
                        </div>
                      )}
                      <div className={s.alimentos}>
                        {lista.map((l) => (
                          <details
                            key={l.nome}
                            className={"card " + s.alimento}
                          >
                            <summary>
                              <span>{l.nome}</span>
                              <strong>
                                {l.coletivas && !l.porcao
                                  ? "Porção pendente"
                                  : quantidade(l.total, l.unidade)}
                              </strong>
                              <small>
                                {l.coletivas && !l.porcao
                                  ? l.coletivas + " porções coletivas"
                                  : quantidade(l.total / dias, l.unidade) +
                                    " por dia"}{" "}
                                · {l.motivo ?? "Vinculado"}
                              </small>
                            </summary>
                            <div className={s.edicao}>
                              {!!l.coletivas && (
                                <label>
                                  Porção coletiva ({l.unidade})
                                  <input
                                    type="number"
                                    min="0.001"
                                    step="0.001"
                                    max="5000"
                                    placeholder={
                                      l.padrao ? String(l.padrao) : "Definir"
                                    }
                                    value={ajustes[l.nome]?.porcao ?? ""}
                                    onChange={(e) =>
                                      atualizar(l.nome, {
                                        porcao:
                                          +e.target.value > 0
                                            ? +e.target.value
                                            : undefined,
                                      })
                                    }
                                  />
                                </label>
                              )}
                              <p className="small">
                                {l.coletivas} × {l.porcao ?? "?"} {l.unidade} +{" "}
                                {quantidade(l.individuais, l.unidade)} dos
                                planos
                              </p>
                              <label>
                                Item do estoque
                                <select
                                  value={l.item?.id ?? ""}
                                  onChange={(e) =>
                                    atualizar(l.nome, {
                                      item: e.target.value,
                                      fator: undefined,
                                    })
                                  }
                                >
                                  <option value="">Sem vínculo</option>
                                  {d.catalogo
                                    .filter(
                                      (i) => unidade(i.unidade) === l.unidade,
                                    )
                                    .map((i) => (
                                      <option key={i.id} value={i.id}>
                                        {i.descricao} · {i.unidade} · {i.codigo}
                                      </option>
                                    ))}
                                </select>
                              </label>
                              {l.item && (
                                <label>
                                  {l.unidade === "g"
                                    ? "Kg de compra por kg servido"
                                    : l.unidade === "un"
                                      ? "Unidades de compra por unidade servida"
                                      : "Litros de compra por litro servido"}
                                  <input
                                    type="number"
                                    step="0.001"
                                    min="0.001"
                                    max="100"
                                    value={ajustes[l.nome]?.fator ?? ""}
                                    placeholder={
                                      l.preparado
                                        ? "Conferir com a cozinha"
                                        : "1"
                                    }
                                    onChange={(e) =>
                                      atualizar(l.nome, {
                                        fator:
                                          +e.target.value > 0
                                            ? +e.target.value
                                            : undefined,
                                      })
                                    }
                                  />
                                </label>
                              )}
                              {l.porDia.map(
                                (q, i) =>
                                  q > 0 && (
                                    <div className={s.linha} key={i}>
                                      {data(d.dias[i].data)}
                                      <b>{quantidade(q, l.unidade)}</b>
                                    </div>
                                  ),
                              )}
                            </div>
                          </details>
                        ))}
                      </div>
                      {!lista.length && (
                        <p>Nenhum alimento encontrado neste filtro.</p>
                      )}
                    </>
                  ) : (
                    <div className="card stack">
                      <h2>Faltas para requisitar</h2>
                      <p className="small">
                        O cálculo desconta uma vez o saldo disponível até{" "}
                        {data(d.fim)} e as quantidades em requisições da cozinha
                        que coincidem com o período, inclusive rascunhos.
                        Confira a aprovação, as datas de entrega e a validade
                        dos lotes.
                      </p>
                      {!!(pendentes.length + calc.avisos.length) && (
                        <p>
                          <b>
                            {pendentes.length + calc.avisos.length} pendências
                          </b>{" "}
                          fora do cálculo de compra. Revise porções, rendimentos
                          e vínculos antes de finalizar.
                        </p>
                      )}
                      {!d.locais ? (
                        <p>
                          Configure os locais da cozinha e do almoxarifado para
                          conferir os saldos.
                        </p>
                      ) : (
                        <>
                          {!compras.length ? (
                            <p>
                              {d.catalogo.length
                                ? "Abra um alimento em Preparo e escolha um item do estoque com unidade compatível."
                                : "O catálogo ainda não tem itens de consumo. Peça ao Almoxarifado para cadastrar os insumos e as unidades. Você já pode copiar a previsão de preparo."}
                            </p>
                          ) : (
                            !faltas.length && (
                              <p>
                                Nenhuma nova falta nos itens vinculados. Confira
                                o que ainda depende de entrega ou transferência.
                              </p>
                            )
                          )}
                          {compras.map((f) => (
                            <div key={f.item.id} className={s.compra}>
                              <div className={s.linha}>
                                <b>{f.item.descricao}</b>
                                <strong>
                                  {f.comprar
                                    ? "Solicitar " +
                                      num(f.comprar) +
                                      " " +
                                      f.item.unidade
                                    : f.em_compra
                                      ? "Em requisição"
                                      : f.transferir
                                        ? "Transferir"
                                        : "Em estoque"}
                                </strong>
                              </div>
                              <p className="small">
                                {f.origem.join(" + ")} · Previsão{" "}
                                {num(f.necessidade)} · Cozinha{" "}
                                {num(f.item.cozinha)} · Transferir{" "}
                                {num(f.transferir)} · Em requisição{" "}
                                {num(f.em_compra)} ({f.item.unidade})
                              </p>
                            </div>
                          ))}
                        </>
                      )}
                      {!d.centro && (
                        <p>
                          Para criar rascunhos, a Nutrição precisa configurar os
                          locais e o centro de custo.{" "}
                          {editar && (
                            <Link href="/nutricao/configuracao">
                              Configurar
                            </Link>
                          )}
                        </p>
                      )}
                      {d.centro && !!faltas.length && (
                        <>
                          <p className="small">
                            O rascunho inclui somente as faltas dos itens
                            vinculados. Confira os preços, complete as
                            estimativas ausentes e envie para aprovação em
                            Compras.
                          </p>
                          <button
                            className="btn btn-primary"
                            disabled={busy}
                            onClick={() =>
                              start(async () =>
                                M(
                                  await requisitar({
                                    inicio,
                                    duracao: dias,
                                    versao: d.versao,
                                    chave,
                                    opcoes,
                                    faltas: faltas.map((x) => ({
                                      id: x.item.id,
                                      q: x.comprar,
                                    })),
                                  }),
                                ),
                              )
                            }
                          >
                            {busy ? "Aguarde…" : "Criar rascunho de requisição"}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  <details className="card">
                    <summary>Lista em texto</summary>
                    <textarea
                      readOnly
                      rows={10}
                      aria-label="Lista de insumos"
                      value={resumo}
                      onFocus={(e) => e.target.select()}
                    />
                  </details>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
