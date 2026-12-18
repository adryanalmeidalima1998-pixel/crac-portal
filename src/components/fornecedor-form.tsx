"use client";
import { useActionState } from "react";
import { acaoFornecedor } from "@/server/actions/fornecedor";
export function Form({
  id,
  op,
  botao,
  children,
}: {
  id?: string;
  op: string;
  botao: string;
  children: React.ReactNode;
}) {
  const [r, act, busy] = useActionState(acaoFornecedor, { erro: "", ok: "" });
  return (
    <form className="stack" action={act}>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id ?? ""} />
      {children}
      {r.erro && (
        <p role="alert" className="alert alert-error">
          {r.erro}
        </p>
      )}
      {r.ok && (
        <p role="status" className="alert alert-success">
          {r.ok}
        </p>
      )}
      <button className="btn" disabled={busy}>
        {busy ? "Salvando…" : botao}
      </button>
    </form>
  );
}
