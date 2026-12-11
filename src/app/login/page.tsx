import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { InstalarNoLogin } from "@/components/instalar-app";
import { usuarioAtual } from "@/server/auth";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  if (await usuarioAtual()) redirect("/");
  const { erro } = await searchParams;
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/crac-escudo-256.png" alt="Escudo do CRAC" />
          <h1>Portal de Gestão</h1>
          <p className="muted small">Clube Recreativo e Atlético Catalano</p>
        </div>
        <LoginForm erro={erro} />
        <InstalarNoLogin />
      </div>
    </main>
  );
}
