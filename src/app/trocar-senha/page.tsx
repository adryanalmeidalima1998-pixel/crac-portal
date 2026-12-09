import { TrocarSenhaForm } from "@/components/auth-forms";
import { exigirUsuario } from "@/server/auth";

export const metadata = { title: "Trocar senha" };

export default async function TrocarSenhaPage() {
  const u = await exigirUsuario();
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/crac-escudo-256.png" alt="Escudo do CRAC" />
          <h1>{u.trocar_senha ? "Crie sua senha" : "Trocar senha"}</h1>
          <p className="muted small">{u.trocar_senha ? "No primeiro acesso, troque a senha provisória." : u.email}</p>
        </div>
        <TrocarSenhaForm />
      </div>
    </main>
  );
}
