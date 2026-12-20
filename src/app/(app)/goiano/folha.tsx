"use client";
import { useState, useTransition } from "react";
import {
  totaisFolha,
  estimar,
  vincularFolha,
  type TotaisFolha,
} from "@/lib/folha-goiano";
import { centavos, moedaCent as br, type Revisao } from "@/lib/previsao";
import { revisar } from "./acoes";
import s from "./plano.module.css";
export function Vincular({ r, alterado }: { r: Revisao; alterado: boolean }) {
  const [f, F] = useState<TotaisFolha | null>(null),
    [erro, E] = useState(""),
    [busy, R] = useTransition();
  const [a, A] = useState(""),
    [b, B] = useState("");
  const ja = r.dados.meses.some((m) =>
    ["2027-01", "2027-02", "2027-03"].includes(m.periodo),
  );
  let encargos = null,
    alerta = "";
  try {
    if (f) encargos = estimar(f, centavos(a), centavos(b));
  } catch {
    alerta =
      "Bases inválidas ou superiores à folha. Confira os salários registrados.";
  }
  if (ja)
    return (
      <section id="folha">
        <h2>Folha e custos do trimestre</h2>
        <p>
          Já há valores em janeiro, fevereiro ou março. Edite os meses na
          projeção mensal para manter as revisões anteriores.
        </p>
        {r.dados.meses
          .filter((m) => /^2027-0[123]$/.test(m.periodo))
          .map((m) => (
            <div key={m.periodo}>
              <b>
                {
                  ["Janeiro", "Fevereiro", "Março"][
                    Number(m.periodo.slice(-2)) - 1
                  ]
                }
              </b>{" "}
              · Folha direta{" "}
              {m.atletas === null || m.comissao === null
                ? "pendente"
                : br(m.atletas + m.comissao)}{" "}
              · Encargos {m.encargos === null ? "pendentes" : br(m.encargos)}
            </div>
          ))}
      </section>
    );
  return (
    <section id="folha">
      <h2>Folha Geral 2027</h2>
      <p>
        Projete janeiro, fevereiro e março com a referência de 20/12/2026. Só
        os totais entram na previsão. O arquivo com os nomes fica neste
        dispositivo.
      </p>
      <label>
        Selecionar planilha original (.xlsx)
        <input
          type="file"
          disabled={busy}
          accept=".xlsx"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            F(null);
            E("");
            A("");
            B("");
            if (!file) return;
            e.target.value = "";
            R(async () => {
              try {
                if (
                  !file.name.toLowerCase().endsWith(".xlsx") ||
                  file.size > 1024 * 1024
                )
                  throw Error();
                const bytes = await file.arrayBuffer();
                const hash = Array.from(
                  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
                  (v) => v.toString(16).padStart(2, "0"),
                ).join("");
                if (
                  hash !==
                  "b529b733fd28181cc574e0373d15240abc720132007dbf1a738ef1ee4e78d15e"
                ) {
                  E(
                    "Escolha a Folha Geral original de 20/12/2026. Para revisões, use os totais mensais ou o CSV abaixo.",
                  );
                  return;
                }
                const { readSheet } = await import("read-excel-file/browser");
                F(totaisFolha(await readSheet(file)));
              } catch {
                E(
                  "Não foi possível validar a planilha. Confira as linhas, os subtotais e o total geral.",
                );
              }
            });
          }}
        />
      </label>
      {f && (
        <>
          <div className={s.grade}>
            <div>
              Atletas · {f.atletas.n}
              <h2>{br(f.atletas.total)}</h2>
            </div>
            <div>
              Funcionários · {f.pessoal.n}
              <h2>{br(f.pessoal.total)}</h2>
            </div>
            <div>
              Folha mensal direta<h2>{br(f.total)}</h2>
            </div>
          </div>
          <p>
            {f.pendentes} remunerações sem valor. As comissões de negociação de
            dezembro ficam fora do trimestre. A equipe técnica permanece na
            folha.
          </p>
          <p>
            Para simular encargos, informe as bases mensais registradas em
            carteira por entidade, sem repetir vínculos. Os percentuais são
            hipóteses da planilha. Deixe em branco se faltar confirmação.
          </p>
          <div className={s.grade}>
            <label>
              CLT Associação · {f.associacao / 100}%
              <input
                inputMode="decimal"
                placeholder="Base mensal em R$"
                value={a}
                onChange={(e) => A(e.target.value)}
              />
            </label>
            <label>
              CLT SAF · {f.saf / 100}%
              <input
                inputMode="decimal"
                placeholder="Base mensal em R$"
                value={b}
                onChange={(e) => B(e.target.value)}
              />
            </label>
          </div>
          {alerta ? (
            <p role="alert">{alerta}</p>
          ) : (
            <div>
              <b>Trimestre · {br((f.total + (encargos ?? 0)) * 3)}</b> ·{" "}
              {encargos === null
                ? "Sem encargos confirmados"
                : "Com " + br(encargos * 3) + " de encargos simulados"}
            </div>
          )}
          <p>
            O registro entra como previsão em revisão, visível à Administração,
            Presidência e Financeiro autorizados. Nenhum título ou pagamento
            será gerado.
          </p>
          {alterado && (
            <p>Salve as alterações do formulário antes de vincular a folha.</p>
          )}
          <button
            type="button"
            className="btn"
            disabled={busy || !!alerta || alterado}
            onClick={() =>
              R(async () => {
                try {
                  const dados = vincularFolha(
                    r.dados,
                    f,
                    "2026-12-20",
                    centavos(a),
                    centavos(b),
                  );
                  E(
                    (await revisar({
                      versao: r.versao,
                      dados,
                      motivo:
                        "Projeção de janeiro a março a partir dos totais da Folha Geral de 20/12/2026.",
                    })) ?? "",
                  );
                } catch {
                  E(
                    "Não foi possível salvar a projeção. Confira os critérios e a versão atual.",
                  );
                }
              })
            }
          >
            Salvar projeção de janeiro a março
          </button>
        </>
      )}
      {erro && <p role="alert">{erro}</p>}
    </section>
  );
}
