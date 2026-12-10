"use client";
/** Formulários do Financeiro gerencial. A regra e a permissão ficam no servidor (gerencialAction). */
import { useActionState, type ReactNode } from "react";
import { gerencialAction } from "@/server/actions/gerencial";

export function FormGer({ campos, rotulo, children, inline, perigo, confirmar, arquivo }: {
  campos: Record<string, string>; rotulo: string; children?: ReactNode; inline?: boolean; perigo?: boolean; confirmar?: string; arquivo?: boolean;
}) {
  const [estado, act, pendente] = useActionState(gerencialAction, null);
  return (
    <form action={act} className={inline ? "toolbar" : "stack"} data-acao={campos.acao} encType={arquivo ? "multipart/form-data" : undefined}
      onSubmit={confirmar ? (e) => { if (!window.confirm(confirmar)) e.preventDefault(); } : undefined}>
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {estado?.ok && <p className="alert alert-success" role="status">{estado.ok}</p>}
      {Object.entries(campos).map(([n, v]) => <input key={n} type="hidden" name={n} value={v} />)}
      {children}
      <div className={inline ? undefined : "toolbar"}><button className={`btn btn-sm ${perigo ? "btn-danger" : ""}`} disabled={pendente}>{pendente ? "..." : rotulo}</button></div>
    </form>
  );
}
