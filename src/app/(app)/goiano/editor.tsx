"use client";
import { useState, useTransition } from "react";
import {
  type Plano,
  type Revisao,
  type Mes,
  apurar,
  centavos,
  moedaCent as br,
  previsao,
} from "@/lib/previsao";
import { revisar } from "./acoes";
import { Captacao } from "./captacao";
import { Vincular } from "./folha";
import { Importar } from "./importar";
import s from "./plano.module.css";
function Campo({
  label,
  n,
  alterar,
}: {
  label: string;
  n: number | null;
  alterar: (n: number | null) => void;
}) {
  const [v, V] = useState(
    n == null
      ? ""
      : (n / 100).toLocaleString("pt-BR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
  );
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        value={v}
        placeholder="A informar"
        aria-invalid={Number.isNaN(n)}
        onChange={(e) => {
          V(e.target.value);
          alterar(centavos(e.target.value));
        }}
      />
    </label>
  );
}
const campos = {
  atletas: "Atletas contratados",
  comissao: "Funcionários e comissão técnica",
  encargos: "Encargos e benefícios adicionais",
  negociacoes: "Em negociação • custo completo",
  operacao: "Outras despesas da competição",
};
export default function Editor({
  lista,
  limites,
  estudo,
}: {
  lista: Revisao[];
  limites: boolean;
  estudo: boolean;
}) {
  const [r] = lista,
    [p, P] = useState<Plano>(r.dados),
    [erro, E] = useState(""),
    [busy, run] = useTransition();
  const [importacao, I] = useState(0);
  const [extra, X] = useState<number | null>(null);
  const a = apurar(p),
    valido = previsao.safeParse(p);
  const mudar = (v: Partial<Plano>) => P({ ...p, conferido: false, ...v });
  function editar(i: number, v: Partial<Mes>) {
    mudar({ meses: p.meses.map((m, j) => (i === j ? { ...m, ...v } : m)) });
  }
  const soma = a.margem;
  return (
    <div className={s.plano}>
      <div>
        <h1>Goiano 2027</h1>
        <p>CRAC · Previsão em revisão · Versão {r.versao}</p>
      </div>
      <section className={s.resumo} aria-live="polite">
        <div>
          <span>Referência da Presidência</span>
          <strong>{br(p.referencia || 0)}</strong>
        </div>
        <div>
          <span>
            {soma == null ? "Custos informados" : "Projeção com negociações"}
          </span>
          <strong>
            {p.meses.length && valido.success ? br(a.total) : "—"}
          </strong>
        </div>
        <div>
          <span>
            {soma != null && soma < 0
              ? "Acima da previsão"
              : "Margem projetada"}
          </span>
          <strong>{soma == null ? "Em aberto" : br(Math.abs(soma))}</strong>
        </div>
        {soma != null && (
          <progress
            aria-label="Uso da referência"
            value={Math.min(p.referencia, a.total)}
            max={p.referencia}
          />
        )}
      </section>
      <p role="status">
        {!p.folha && estudo
          ? "Folha recebida para conferência. "
          : !p.folha
            ? "Folha ainda sem vínculo com esta previsão. "
            : soma == null
              ? "Aguardando conferência dos valores e do escopo. "
              : a.alerta
                ? "A projeção atingiu a faixa de alerta. "
                : ""}
        Esta previsão não libera caixa nem reserva orçamento.
      </p>
      <Vincular r={r} alterado={p!==r.dados} />
      {p.meses.length>0&&valido.success&&<Captacao plano={p} />}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const motivo = new FormData(e.currentTarget).get("motivo");
          if (!valido.success) {
            E(
              valido.error.issues.find((x) => x.code === "custom")?.message ||
                "Revise valores e meses. Use vírgula para centavos.",
            );
            return;
          }
          run(async () => {
            try {
              E((await revisar({ dados: p, motivo, versao: r.versao })) ?? "");
            } catch {
              E("Falha ao gravar. Verifique o histórico antes de repetir.");
            }
          });
        }}
      >
        <fieldset disabled={busy}>
          <h2>Período e despesas incluídas</h2>
          <div className={s.grade}>
            {limites && (
              <Campo
                label="Referência (R$)"
                n={p.referencia}
                alterar={(v) => mudar({ referencia: v ?? 0 })}
              />
            )}
            <label>
              Escopo
              <select
                disabled={!limites}
                value={p.escopo}
                onChange={(e) =>
                  mudar({ escopo: e.target.value as Plano["escopo"] })
                }
              >
                <option value="pendente">A definir</option>
                <option value="folha">Somente folha</option>
                <option value="competicao">Toda a competição</option>
              </select>
            </label>
            <label>
              Data da folha
              <input
                type="date"
                value={p.folha}
                onChange={(e) => mudar({ folha: e.target.value })}
              />
            </label>
            <label>
              Alerta opcional (%)
              <input
                type="number"
                min="1"
                max="100"
                disabled={!limites}
                placeholder="Sem alerta"
                value={p.alerta ?? ""}
                onChange={(e) =>
                  mudar({ alerta: e.target.value ? +e.target.value : null })
                }
              />
            </label>
          </div>
          <label>
            Equipe, período, pré-temporada e critérios de custo
            <textarea
              value={p.criterio}
              maxLength={400}
              onChange={(e) => mudar({ criterio: e.target.value })}
            />
          </label>
          <h2>Projeção mensal</h2>
          <p>
            Informe totais em reais, sem nomes. Ao fechar uma negociação,
            transfira o custo para contratados. Inclua cada benefício uma única
            vez. Zero indica ausência de custo.
          </p>
          <Importar
            meses={p.meses}
            aplicar={(meses) => {
              mudar({ meses, folha: "" });
              I(importacao + 1);
              E("");
            }}
          />
          {p.meses.map((m, i) => (
            <section
              key={importacao + "-" + i + "-" + p.meses.length}
              className={s.grade}
            >
              <label>
                Mês de referência
                <input
                  type="month"
                  required
                  value={m.periodo}
                  onChange={(e) => editar(i, { periodo: e.target.value })}
                />
              </label>
              {(Object.keys(campos) as (keyof typeof campos)[])
                .filter(
                  (k) =>
                    k !== "operacao" ||
                    p.escopo !== "folha" ||
                    m.operacao != null,
                )
                .map((k) => (
                  <Campo
                    key={k}
                    label={campos[k]}
                    n={m[k]}
                    alterar={(v) => editar(i, { [k]: v })}
                  />
                ))}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  mudar({ meses: p.meses.filter((_, j) => j !== i) })
                }
              >
                Retirar mês
              </button>
            </section>
          ))}
          <div>
            <button
              type="button"
              disabled={p.meses.length >= 24}
              className="btn btn-ghost"
              onClick={() =>
                mudar({
                  meses: [
                    ...p.meses,
                    {
                      periodo: "",
                      atletas: null,
                      comissao: null,
                      encargos: null,
                      negociacoes: null,
                      operacao: null,
                    },
                  ],
                })
              }
            >
              + Adicionar mês
            </button>
          </div>
          {p.meses.length > 0 && (
            <p>
              Contratados e encargos {br(a.fixo || 0)} · Negociações{" "}
              {br(a.negociado || 0)} · Operação {br(a.outros || 0)}
            </p>
          )}
          <label>
            <input
              type="checkbox"
              checked={p.conferido}
              onChange={(e) => mudar({ conferido: e.target.checked })}
            />{" "}
            Conferi o período completo e os custos sem duplicidades.
          </label>
          <label>
            Motivo da revisão
            <input name="motivo" required minLength={4} maxLength={300} />
          </label>
          {erro && <p role="alert">{erro}</p>}
          <div>
            <button className="btn">
              {busy ? "Gravando…" : "Salvar nova versão"}
            </button>
          </div>
        </fieldset>
      </form>
      {soma != null && (
        <section>
          <h2>Simular uma contratação</h2>
          <Campo
            label="Custo adicional de todo o período (R$)"
            n={extra}
            alterar={X}
          />
          <p>
            Margem após a simulação ·{" "}
            {Number.isFinite(extra) ? br(soma - (extra ?? 0)) : "—"} · Simulação
            local, sem gravação
          </p>
        </section>
      )}
      <section>
        <h2>Últimas revisões</h2>
        {lista.map((x) => (
          <details key={x.versao}>
            <summary>
              v{x.versao} · {x.data} · {x.autor} · {br(x.dados.referencia)}
            </summary>
            <p>{x.motivo}</p>
            <p>
              {x.dados.criterio} · Folha {x.dados.folha || "pendente"} ·{" "}
              {x.dados.escopo} ·{" "}
              {x.dados.conferido ? "Conferido" : "Em revisão"}
            </p>
            {x.dados.meses.map((m) => (
              <p key={m.periodo}>
                {m.periodo} ·{" "}
                {Object.entries(campos)
                  .map(([k, l]) => {
                    const v = m[k as keyof typeof campos];
                    return l + " " + (v == null ? "—" : br(v));
                  })
                  .join(" / ")}
              </p>
            ))}
          </details>
        ))}
      </section>
    </div>
  );
}
