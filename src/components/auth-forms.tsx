const MENSAGENS: Record<string, string> = {
  campos: "Informe e-mail e senha.",
  credenciais: "E-mail ou senha incorretos.",
  curta: "A nova senha precisa ter pelo menos 8 caracteres.",
  confirmacao: "A confirmação não confere.",
  senha_atual: "Senha atual incorreta.",
  formulario: "Abra o formulário novamente e tente de novo.",
  indisponivel: "O portal está temporariamente indisponível. Tente novamente.",
};

function ErroAutenticacao({ codigo }: { codigo?: string }) {
  if (!codigo || !Object.hasOwn(MENSAGENS, codigo)) return null;
  return <p className="alert alert-error" role="alert">{MENSAGENS[codigo]}</p>;
}

export function LoginForm({ erro }: { erro?: string }) {
  return (
    <form action="/api/auth/entrar" method="post" className="stack">
      <ErroAutenticacao codigo={erro} />
      <label>E-mail<input name="email" type="email" autoComplete="username" required autoFocus /></label>
      <label>Senha<input name="senha" type="password" autoComplete="current-password" required /></label>
      <button className="btn">Entrar</button>
    </form>
  );
}

export function TrocarSenhaForm({ erro }: { erro?: string }) {
  return (
    <form action="/api/auth/senha" method="post" className="stack">
      <ErroAutenticacao codigo={erro} />
      <label>Senha atual<input name="atual" type="password" autoComplete="current-password" required /></label>
      <label>Nova senha<input name="nova" type="password" autoComplete="new-password" minLength={8} required /></label>
      <label>Confirmar nova senha<input name="confirmacao" type="password" autoComplete="new-password" minLength={8} required /></label>
      <button className="btn">Salvar nova senha</button>
    </form>
  );
}
