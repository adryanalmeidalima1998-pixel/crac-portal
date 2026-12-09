"use client";
import { useActionState } from "react";
import { loginAction, trocarSenhaAction } from "@/server/actions/auth";

export function LoginForm() {
  const [estado, acao, pendente] = useActionState(loginAction, null);
  return (
    <form action={acao} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <label>E-mail<input name="email" type="email" autoComplete="username" required autoFocus /></label>
      <label>Senha<input name="senha" type="password" autoComplete="current-password" required /></label>
      <button className="btn" disabled={pendente}>{pendente ? "Entrando..." : "Entrar"}</button>
    </form>
  );
}

export function TrocarSenhaForm() {
  const [estado, acao, pendente] = useActionState(trocarSenhaAction, null);
  return (
    <form action={acao} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <label>Senha atual<input name="atual" type="password" autoComplete="current-password" required /></label>
      <label>Nova senha<input name="nova" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label>Confirmar nova senha<input name="confirmacao" type="password" autoComplete="new-password" minLength={8} required /></label>
      <button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar nova senha"}</button>
    </form>
  );
}
