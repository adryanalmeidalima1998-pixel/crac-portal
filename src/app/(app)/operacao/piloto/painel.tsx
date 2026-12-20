"use client";
import { useState } from "react";
export function Painel() {
  const [file, setFile] = useState<File>(),
    [hash, setHash] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  async function ler() {
    if (!file) return;
    setBusy(true);
    try {
      const res = await fetch("/api/piloto/v1", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(hash ? { "X-Confirmar": hash } : {}),
        },
        body: file,
      });
      const r = await res.json();
      setHash("");
      if (!res.ok) {
        setMsg(r.erro);
        return;
      }
      if (!r.id) setHash(r.hash);
      const unidade =
        r.tipo === "fisiologia"
          ? "participantes"
          : r.tipo === "imprensa"
            ? "páginas"
            : "jogadores";
      setMsg(
        (r.id
          ? r.repetido
            ? "Já conferido"
            : "Protocolo " + r.id.slice(0, 8)
          : "Prévia") +
          " · " +
          r.partida +
          " · " +
          r.dia +
          " · " +
          r.quantidade +
          " " +
          unidade,
      );
    } catch {
      setMsg("Falha de comunicação. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <label>
        Arquivo de teste · JSON de até 32 KiB
        <input
          disabled={busy}
          type="file"
          accept=".json"
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            setMsg("");
            setHash("");
          }}
        />
      </label>
      <p role="status">{msg}</p>
      <div>
        <button className="btn" disabled={busy || !file} onClick={ler}>
          {hash ? "Registrar conferência" : "Conferir prévia"}
        </button>
      </div>
    </div>
  );
}
