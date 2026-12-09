"use client";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

export type FormState = {
  error?: string;
  success?: string;
  secret?: { label: string; value: string };
  /** Navegação completa após a action (passa pelo roteamento por subdomínio, ao contrário do redirect() da action). */
  redirectTo?: string;
} | null;
type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function SubmitButton({ children, variant }: { children: React.ReactNode; variant?: "ghost" | "danger" }) {
  const { pending } = useFormStatus();
  const cls = variant === "ghost" ? "btn btn-ghost" : variant === "danger" ? "btn btn-danger" : "btn";
  return (
    <button type="submit" className={cls} disabled={pending}>
      {pending ? "Salvando..." : children}
    </button>
  );
}

/** Formulário ligado a uma server action, com mensagem de erro/sucesso acessível. O React 19 limpa os campos após o envio. */
export function ActionForm({
  action,
  children,
  className = "stack",
  id,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  /** Permite campos fora do formulário (atributo form="id"). */
  id?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  useEffect(() => {
    if (state?.redirectTo) window.location.assign(state.redirectTo);
  }, [state]);
  return (
    <form action={formAction} className={className} id={id}>
      {state?.error && <div className="alert alert-error" role="alert">{state.error}</div>}
      {state?.success && <div className="alert alert-success" role="status">{state.success}</div>}
      {state?.secret && <SecretBox label={state.secret.label} value={state.secret.value} />}
      {children}
    </form>
  );
}

/** Botão de sair: encerra a sessão no servidor e recarrega no login do mesmo link. */
export function LogoutButton({ action }: { action: () => Promise<void> }) {
  return (
    <button
      type="button"
      className="btn btn-ghost"
      style={{ color: "#dbe3ec", width: "100%" }}
      onClick={async () => {
        await action();
        window.location.assign("/login");
      }}
    >
      Sair
    </button>
  );
}

/** Destaque para a senha provisória: aparece uma única vez, então precisa ser impossível de não ver. */
export function SecretBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="secret-box" role="alert">
      <div className="secret-box-title">Copie agora: isto não aparece de novo</div>
      <div className="small">{label}</div>
      <div className="secret-box-row">
        <code className="secret-box-value">{value}</code>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
    </div>
  );
}
