"use client";
import { useActionState, type ReactNode } from "react";
export function RotinaForm({
  action,
  botao,
  children,
}: {
  action: (f: FormData) => Promise<string>;
  botao: string;
  children: ReactNode;
}) {
  const [msg, enviar, pendente] = useActionState(
    async (_: string, f: FormData) => action(f),
    "",
  );
  return (
    <form
      action={enviar}
      className="card toolbar"
      style={{ padding: 14, marginBlock: 10, flexWrap: "wrap" }}
    >
      {children}
      <button disabled={pendente} className="btn">
        {pendente ? "Gravando…" : botao}
      </button>
      <span role="status">{msg}</span>
    </form>
  );
}
