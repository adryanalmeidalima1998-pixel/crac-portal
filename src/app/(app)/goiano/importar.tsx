"use client";
import { useState } from "react";
import { type Mes, cabecalho, lerTotais, moedaCent } from "@/lib/previsao";
export function Importar({
  meses,
  aplicar,
}: {
  meses: Mes[];
  aplicar: (m: Mes[]) => void;
}) {
  const [previa, P] = useState<Mes[]>([]),
    [erro, E] = useState("");
  return (
    <details>
      <summary>Importar totais da folha em CSV</summary>
      <p>
        Use apenas valores mensais consolidados, sem dados individuais. Informe
        o mês como 2027-01 e os centavos com vírgula. O arquivo é lido neste
        dispositivo.
      </p>
      <a
        href={
          "data:text/csv;charset=utf-8," +
          encodeURIComponent("\ufeff" + cabecalho + "\r\n")
        }
        download="modelo-goiano.csv"
      >
        Baixar modelo vazio
      </a>
      <label>
        Arquivo CSV de até 32 KB
        <input
          type="file"
          accept=".csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            P([]);
            E("");
            if (!f) return;
            e.target.value = "";
            try {
              if (f.size > 32768 || !f.name.toLowerCase().endsWith(".csv"))
                throw Error("Use um CSV de até 32 KB.");
              P(lerTotais(await f.text()));
            } catch (err) {
              E(err instanceof Error ? err.message : "Arquivo inválido.");
            }
          }}
        />
      </label>
      {erro && <p role="alert">{erro}</p>}
      {previa.length > 0 && (
        <>
          <h3>Prévia da substituição</h3>
          {previa.map((m) => (
            <p key={m.periodo}>
              {m.periodo} · Atletas{" "}
              {m.atletas == null ? "—" : moedaCent(m.atletas)} · Comissão{" "}
              {m.comissao == null ? "—" : moedaCent(m.comissao)} · Encargos{" "}
              {m.encargos == null ? "—" : moedaCent(m.encargos)} · Negociações{" "}
              {m.negociacoes == null ? "—" : moedaCent(m.negociacoes)} ·
              Operação {m.operacao == null ? "—" : moedaCent(m.operacao)}
            </p>
          ))}
          <p>
            A prévia substitui os {meses.length} meses do formulário. A versão
            anterior continua no histórico. Revise a data da folha e salve para
            concluir.
          </p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              aplicar(previa);
              P([]);
            }}
          >
            Aplicar prévia ao formulário
          </button>{" "}
          <button className="btn btn-ghost" type="button" onClick={() => P([])}>
            Descartar
          </button>
        </>
      )}
    </details>
  );
}
