"use client";
import { impacto } from "@/lib/custo-goiano";
import { useState } from "react";
import {
  encargo,
  proposta,
  modelo,
  projetar,
  type Modelo,
} from "@/lib/custo-goiano";
import { centavos, moedaCent as br } from "@/lib/previsao";
import s from "./custo-goiano.module.css";
type Historico = { versao: number; plano: number; dados: Modelo; data: string };
function Valor({
  label,
  n,
  mudar,
  percentual = false,
}: {
  label: string;
  n: number | null;
  mudar: (v: number | null) => void;
  percentual?: boolean;
}) {
  const [v, V] = useState(
    n === null
      ? ""
      : (n / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }),
  );
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        placeholder="A informar"
        aria-invalid={
          n !== null &&
          (!Number.isSafeInteger(n) || n > (percentual ? 10000 : 99999999999))
        }
        value={v}
        onChange={(e) => {
          V(e.target.value);
          mudar(centavos(e.target.value));
        }}
      />
    </label>
  );
}
function linha(nome: string, v: number | null) {
  return (
    <div className={s.par}>
      <span>{nome}</span>
      <b>{v === null ? "Pendente" : br(v)}</b>
    </div>
  );
}
export function Proposta({
  contexto,
}: {
  contexto?: { projecao: ReturnType<typeof projetar>; dados: Modelo };
}) {
  const [salario, S] = useState<number | null>(null),
    [outros, O] = useState<number | null>(0),
    [unico, U] = useState<number | null>(0),
    [meses, M] = useState(3),
    [vinculo, V] = useState(""),
    [taxa, T] = useState<number | null>(null);
  let a = null;
  try {
    if (
      vinculo &&
      salario !== null &&
      outros !== null &&
      unico !== null &&
      taxa !== null
    )
      a = proposta(salario, taxa, outros, unico, meses);
  } catch {
    a = null;
  }
  const efeito =
    a && contexto ? impacto(contexto.projecao, contexto.dados, a, meses) : null;
  return (
    <section className={s.sim}>
      <h2>Quanto a proposta custa ao clube?</h2>
      <p>
        Compare o valor registrado com o custo mensal e o contrato inteiro. As
        taxas da folha são estimativas editáveis. Confirme a incidência com a
        Contabilidade.
      </p>
      <div className={s.grid}>
        <label>
          Vínculo simulado
          <select
            value={vinculo}
            onChange={(e) => {
              V(e.target.value);
              T(
                ({ a: 6000, s: 3900, p: 0 } as Record<string, number>)[
                  e.target.value
                ] ?? null,
              );
            }}
          >
            <option value="">Escolha o vínculo</option>
            <option value="a">CLT · Associação</option>
            <option value="s">CLT · SAF</option>
            <option value="p">Contrato PJ</option>
          </select>
        </label>
        <Valor
          label={
            vinculo === "p"
              ? "Valor mensal do contrato (R$)"
              : "Salário em carteira (R$)"
          }
          n={salario}
          mudar={S}
        />
        <Valor
          key={vinculo}
          label="Encargos estimados (%)"
          percentual
          n={taxa}
          mudar={T}
        />
        <Valor label="Outros custos por mês (R$)" n={outros} mudar={O} />
        <Valor label="Custo único (R$)" n={unico} mudar={U} />
        <label>
          Meses de contrato
          <input
            type="number"
            min={1}
            max={60}
            value={meses || ""}
            onChange={(e) => M(+e.target.value)}
          />
        </label>
      </div>
      <div aria-live="polite">
        {a ? (
          <>
            {linha("Encargo por mês", a.encargos)}
            {linha("Custo mensal", a.mensal)}
            {linha("Custo total com parcela única", a.total)}
            {efeito && (
              <>
                <h3 style={{ marginTop: 16 }}>
                  Se a contratação começar no primeiro mês do estudo
                </h3>
                {linha("Acréscimo no período simulado", efeito.custo)}
                {linha("Projeção com a proposta", efeito.total)}
                {linha(
                  efeito.diferenca < 0
                    ? "Acima da referência"
                    : "Diferença até a referência",
                  Math.abs(efeito.diferenca),
                )}
                {linha("Meta de captação com a proposta", efeito.meta)}
                <small>
                  Considere apenas uma contratação nova, fora da folha atual. O
                  cálculo termina no fim do período ou do contrato, o que
                  ocorrer primeiro. A simulação não é gravada junto com o
                  estudo.
                </small>
              </>
            )}
          </>
        ) : (
          <p>
            Selecione o vínculo, informe os valores e escolha de 1 a 60 meses.
          </p>
        )}
      </div>
      <small>
        Inclua em outros custos apenas valores fora da base já calculada. Em
        contratos PJ, 0% na folha não elimina tributos ou retenções. Esta
        simulação fica no dispositivo e não cria proposta, reserva ou pagamento.
      </small>
    </section>
  );
}
function baixar(d: Modelo) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(d)], { type: "application/json" }),
  );
  a.download = "CRAC_Cenario_Reservado.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function Estudo({
  referencia,
  plano,
  lista,
  salvar,
}: {
  referencia: number;
  plano: number;
  lista: Historico[];
  salvar?: (entrada: unknown) => Promise<string | null>;
}) {
  const [d, D] = useState<Modelo | null>(lista[0]?.dados ?? null),
    [erro, E] = useState(""),
    [seq, Q] = useState(0),
    [busy, B] = useState(false);
  const orig = d?.origem;
  const r = modelo.safeParse(d);
  const p = r.success ? projetar(r.data, referencia) : null;
  const editar = (v: Partial<Modelo>) => {
    if (d) D({ ...d, ...v });
    E("");
  };
  const usar = (v: Modelo) => {
    D(v);
    Q((x) => x + 1);
    E("");
  };
  const versao = lista[0]?.versao ?? 0;
  return (
    <main className={s.wrap}>
      <div className={s.head}>
        <div>
          <h1>Folha e captação</h1>
          <p>
            Goiano 2027 · Estudo reservado à Presidência
            {salvar ? " · Revisão " + versao : " · Cópia local"}
          </p>
        </div>
        <div>
          <small>Referência orçamentária</small>
          <strong>{br(referencia)}</strong>
        </div>
      </div>
      {!salvar && (
        <p>
          Os dados ficam neste arquivo. Para levar o estudo ao portal, baixe o
          cenário e importe em Goiano 2027 › Folha e captação. Compartilhe
          somente em canal restrito.
        </p>
      )}
      {lista[0] && lista[0].plano !== plano && (
        <p role="alert">
          A referência mudou desde o último estudo. Revise a comparação.
        </p>
      )}
      {d && orig && (
        <div className={s.content} key={seq}>
          <div className={s.card}>
            <h2>
              Projeção de {d.duracao} {d.duracao === 1 ? "mês" : "meses"}
            </h2>
            <div className={s.grid}>
              <label>
                Primeiro mês
                <select
                  value={d.inicio}
                  onChange={(e) =>
                    editar({
                      inicio: e.target.value as Modelo["inicio"],
                      comissaoDezembro: null,
                    })
                  }
                >
                  {["2026-12", "2027-01", "2027-02", "2027-03"].map((m, i) => (
                    <option value={m} key={m}>
                      {
                        [
                          "Dezembro de 2026",
                          "Janeiro de 2027",
                          "Fevereiro de 2027",
                          "Março de 2027",
                        ][i]
                      }
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Período
                <select
                  value={d.duracao}
                  onChange={(e) => editar({ duracao: +e.target.value })}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                    <option key={i} value={i}>
                      {i} {i === 1 ? "mês" : "meses"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>
              Mesma folha mensal nos meses simulados, sem proporcionalidade por
              apresentação ou término do contrato. Confirme a permanência de
              cada vínculo.
            </p>
            {p ? (
              <div aria-live="polite">
                <small>
                  {p.completo
                    ? "Custo projetado"
                    : "Subtotal informado · estimativa parcial"}
                </small>
                <strong className={s.total}>{br(p.total)}</strong>
                <progress
                  max={referencia}
                  value={Math.min(referencia, p.total)}
                  aria-label="Fração da referência"
                />
                {linha("Remuneração direta", p.direto)}
                {linha("Encargos do período", p.encargos)}
                {linha(
                  "Complementos mensais no período",
                  d.adicional === null ? null : d.adicional * d.duracao,
                )}
                {linha(
                  "Operação do período",
                  d.operacao === null ? null : d.operacao * d.duracao,
                )}
                {d.inicio === "2026-12" &&
                  linha("Comissões de dezembro", d.comissaoDezembro)}
                {linha(
                  p.diferenca < 0
                    ? "Excesso sobre a referência"
                    : "Diferença até a referência",
                  Math.abs(p.diferenca),
                )}
                <small>
                  A diferença considera apenas os itens preenchidos. O orçamento
                  não comprova entrada de caixa.
                </small>
                <details>
                  <summary>Ver projeção por mês</summary>
                  {p.meses.map((m) => (
                    <div key={m.periodo}>
                      {linha(m.periodo, m.total)}
                      <small>
                        Comissões financeiras ·{" "}
                        {m.comissoes === null ? "pendentes" : br(m.comissoes)}
                      </small>
                    </div>
                  ))}
                </details>
              </div>
            ) : (
              <p role="alert">
                Confira os valores e percentuais. As duas bases somadas não
                podem superar a folha mensal.
              </p>
            )}
          </div>
          <div className={s.card}>
            <h2>Folha de referência</h2>
            <p>
              Recebida em {orig.data.split("-").reverse().join("/")} · Folha
              Geral 2027
            </p>
            {linha(orig.nAtletas + " atletas com valor", orig.atletas)}
            {linha(orig.nPessoal + " funcionários", orig.funcionarios)}
            {linha("Total mensal · E62", orig.global)}
            <small>
              {orig.nPendentes} registros de estabilidade sem valor. Benefícios
              e comissões do PDF ficam separados até a conferência.
            </small>
            <h2>Quanto buscar no Marketing?</h2>
            <Valor
              label="Recursos confirmados para o período (R$)"
              n={d.cobertura}
              mudar={(cobertura) => editar({ cobertura })}
            />
            <strong className={s.meta}>
              {p?.meta == null ? "A confirmar" : br(p.meta)}
            </strong>
            <p>
              {p?.meta == null
                ? "Complete as bases, os custos e a cobertura. Preencha zero apenas quando confirmado."
                : "Custo projetado menos recursos confirmados para o mesmo objeto e período, com mínimo zero."}
            </p>
            <small>
              Considere apenas recursos disponíveis para a finalidade. A meta é
              uma estimativa de captação adicional, sem efeito no caixa.
            </small>
          </div>
          <div className={s.wide}>
            <h2>O que entra na conta</h2>
            <p>
              Preencha o salário mensal em carteira de cada entidade, já
              incluído na folha. Somente os encargos calculados são
              acrescentados. Use bases distintas para evitar duplicidade.
            </p>
            <div className={s.grid}>
              <Valor
                label="CLT · Associação (R$)"
                n={d.baseAssociacao}
                mudar={(baseAssociacao) => editar({ baseAssociacao })}
              />
              <Valor
                label="Associação (%)"
                n={d.percentualA}
                percentual
                mudar={(v) => editar({ percentualA: v ?? NaN })}
              />
              <Valor
                label="CLT · SAF (R$)"
                n={d.baseSaf}
                mudar={(baseSaf) => editar({ baseSaf })}
              />
              <Valor
                label="SAF (%)"
                n={d.percentualS}
                percentual
                mudar={(v) => editar({ percentualS: v ?? NaN })}
              />
              <Valor
                label="Complementos por mês (R$)"
                n={d.adicional}
                mudar={(adicional) => editar({ adicional })}
              />
              <Valor
                label="Operação por mês (R$)"
                n={d.operacao}
                mudar={(operacao) => editar({ operacao })}
              />
              {d.inicio === "2026-12" && (
                <Valor
                  label="Comissões únicas em dezembro (R$)"
                  n={d.comissaoDezembro}
                  mudar={(comissaoDezembro) => editar({ comissaoDezembro })}
                />
              )}
            </div>
            <small>
              Parâmetros da planilha, D65 a D67. A parcela sem base CLT não
              recebe encargo nesta simulação. PJ consta com 0% na folha.
              Confirme o tratamento com a Contabilidade. Em complementos, inclua
              apenas custos ainda ausentes, como moradia confirmada à parte.
            </small>
            {p && (
              <details>
                <summary>Comparar hipóteses de encargos</summary>
                <p>
                  Quanto custaria a folha direta caso 100% dos valores fossem
                  base registrada em uma única entidade? São simulações
                  alternativas, sem complementos, operação ou comissão
                  financeira.
                </p>
                {linha("Sem encargos", p.direto)}
                {linha(
                  "Toda a base na SAF · " + d.percentualS / 100 + "%",
                  p.direto + d.duracao * encargo(orig.global, d.percentualS),
                )}
                {linha(
                  "Toda a base na Associação · " + d.percentualA / 100 + "%",
                  p.direto + d.duracao * encargo(orig.global, d.percentualA),
                )}
              </details>
            )}
          </div>
          <div className={s.wide}>
            <h2>Conferência de dezembro</h2>
            <p>
              PDF de despesas · {orig.nPdf} atletas com valor. A partir de
              janeiro, a comissão de negociação sai integralmente. A comissão
              técnica permanece na folha de funcionários.
            </p>
            <div className={s.grid}>
              {(
                [
                  ["Linhas individuais", orig.linhas],
                  ["Resumo impresso", orig.impresso],
                ] as const
              ).map(([t, x]) => (
                <div key={t}>
                  <h3>{t}</h3>
                  {linha("Salários", x.salarios)}
                  {linha("Moradia", x.moradia)}
                  {linha("Comissões", x.comissoes)}
                  {linha("Total de dezembro", x.total)}
                  {linha("Sem comissões em janeiro", x.total - x.comissoes)}
                </div>
              ))}
            </div>
            <p className={s.notice}>
              Diferença no PDF de{" "}
              {br(Math.abs(orig.linhas.total - orig.impresso.total))}. A soma
              das remunerações de atletas da planilha também difere dos salários
              detalhados no PDF em{" "}
              {br(Math.abs(orig.linhas.salarios - orig.atletas))}. Confira os
              vínculos, a moradia e a abrangência de cada arquivo antes do
              fechamento.
            </p>
          </div>
          <div className={s.wide}>
            <h2>Guardar o estudo</h2>
            <label>
              Critério e motivo da revisão, sem nomes ou documentos
              <textarea
                maxLength={280}
                value={d.nota}
                onChange={(e) => editar({ nota: e.target.value })}
              />
            </label>
            <div className={s.buttons}>
              {salvar && (
                <button
                  disabled={!p || busy}
                  onClick={async () => {
                    B(true);
                    try {
                      const msg = await salvar({ dados: d, plano, versao });
                      if (msg) E(msg);
                      else window.location.reload();
                    } catch {
                      E("Confira o histórico antes de repetir.");
                    } finally {
                      B(false);
                    }
                  }}
                >
                  Salvar estudo privado
                </button>
              )}
              <button disabled={!p} onClick={() => baixar(d)}>
                Baixar cenário reservado
              </button>
            </div>
            <small>
              O estudo não altera os valores da previsão oficial, não cria
              título e não movimenta recursos.
            </small>
            {salvar && lista.length > 0 && (
              <details>
                <summary>Histórico recente</summary>
                {lista.map((h) => (
                  <div key={h.versao} className={s.par}>
                    <span>
                      v{h.versao} · {h.data} · {h.dados.nota}
                    </span>
                    <button onClick={() => usar(h.dados)}>Rever</button>
                  </div>
                ))}
              </details>
            )}
          </div>
        </div>
      )}
      {salvar && (
        <div className={s.card}>
          <label>
            Importar cenário reservado (.json)
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  if (f.size > 12000) throw Error();
                  const item = modelo.parse(JSON.parse(await f.text()));
                  usar(item);
                } catch {
                  E(
                    "Confira o arquivo de totais e os valores. Use o cenário reservado de até 12 KB.",
                  );
                }
                e.target.value = "";
              }}
            />
          </label>
          <small>
            A prévia substitui os campos em edição. Confira os valores e salve
            uma revisão para gravar.
          </small>
        </div>
      )}
      {erro && <p role="alert">{erro}</p>}
      <Proposta contexto={p && d ? { projecao: p, dados: d } : undefined} />
    </main>
  );
}
