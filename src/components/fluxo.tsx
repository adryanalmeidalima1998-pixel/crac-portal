"use client";
import { useActionState, type ReactNode } from "react";
import { fluxo } from "@/server/actions/fluxos";
export function Fluxo({
  op,
  id = "",
  botao,
  children,
}: {
  op: string;
  id?: string;
  botao: string;
  children?: ReactNode;
}) {
  const [s, a, p] = useActionState(fluxo, null);
  return (
    <form action={a} className="stack protocolo" aria-busy={p}>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id} />
      <div className="camposFluxo">{children}</div>
      {s?.erro && (
        <p role="alert" className="alert alert-error">
          {s.erro}
        </p>
      )}
      {s?.ok && (
        <p role="status" className="alert alert-success">
          {s.ok}
        </p>
      )}
      <div>
        <button disabled={p} className="btn">
          {p ? "Registrando…" : botao}
        </button>
      </div>
    </form>
  );
}
export function Campo({
  n,
  l,
  t = "text",
  o,
  v,
  opcional = false,
}: {
  n: string;
  l: string;
  t?: string;
  o?: string[] | [string, string][];
  v?: string;
  opcional?: boolean;
}) {
  const a = { name: n, required: !opcional, defaultValue: v || "" };
  return (
    <label>
      {l}
      {o ? (
        <select {...a}>
          <option value="">Selecione</option>
          {o.map((x) => {
            const [k, s] = typeof x === "string" ? [x, x] : x;
            return (
              <option value={k} key={k}>
                {s}
              </option>
            );
          })}
        </select>
      ) : t === "area" ? (
        <textarea {...a} rows={3} />
      ) : (
        <input
          {...a}
          type={t}
          autoComplete={
            t === "password"
              ? "current-password"
              : n === "otp"
                ? "one-time-code"
                : "off"
          }
          step={t === "number" ? "0.01" : undefined}
        />
      )}
    </label>
  );
}
