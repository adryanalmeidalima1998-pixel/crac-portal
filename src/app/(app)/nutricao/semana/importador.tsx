"use client";
import { useState } from "react";
import { receber } from "./acoes";
import { data } from "@/lib/format";
export function Importador() {
  const [estado, set] = useState<Awaited<ReturnType<typeof receber>>>(),
    [busy, setBusy] = useState(false);
  const r = estado?.resumo;
  return (
    <details className="card">
      <summary style={{ cursor: "pointer" }}>Importar lote da Nutrição</summary>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (r) f.set("digest", r.digest);
          setBusy(true);
          try {
            set(await receber(f));
          } catch {
            set({
              erro: "Falha ao transmitir. Consulte a ficha antes de repetir.",
            });
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="small muted">
          JSON interno até 3,85 MB. Confira os vínculos antes de publicar a
          semana e as porções. O recebimento define o início operacional dos
          planos.
        </p>
        <label>
          Lote do elenco
          <input
            name="lote"
            required
            type="file"
            accept=".json"
            disabled={busy}
            onChange={() => set(undefined)}
          />
        </label>
        {estado?.erro && <p role="alert">{estado.erro}</p>}
        {r && (
          <div role="status" className="stack">
            <strong>
              {estado?.salvo ? "Lote registrado" : "Prévia sem gravação"} ·{" "}
              {data(r.recebido)}
            </strong>
            <p>
              {r.nomes.length} vínculos conferidos · {r.avaliacoes} avaliações
              de {data(r.data)} · {r.anamneses} anamneses{" "}
              {r.fisio && "· Fisioterapia de " + data(r.fisio)}
            </p>
            <p>
              35 refeições da semana · {r.planos.length} planos com porções para
              a cozinha — {r.planos.join(", ")}
            </p>
            <p>
              {r.consultas.length} sugestões de consulta —{" "}
              {r.consultas.join(", ")}
            </p>
            <details>
              <summary>Conferir elenco</summary>
              {r.nomes.join(" · ")}
            </details>
          </div>
        )}
        {!estado?.salvo && (
          <button disabled={busy} className="btn btn-primary">
            {busy
              ? "Processando…"
              : r
                ? "Registrar fichas e publicar porções"
                : "Conferir arquivo"}
          </button>
        )}
      </form>
    </details>
  );
}
