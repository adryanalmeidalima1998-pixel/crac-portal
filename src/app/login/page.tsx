import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { InstalarNoLogin } from "@/components/instalar-app";
import { usuarioAtual } from "@/server/auth";
import { ArrowUpRight } from "lucide-react";
export const metadata = { title: "Entrar" };
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  if (await usuarioAtual()) redirect("/");
  const { erro } = await searchParams;
  return (
    <main className="entrada">
      <section>
        <div>
          <img
            src="/brand/crac-escudo-256.png"
            alt="Escudo do CRAC"
            className="marca-acesso"
          />
          <h1>Portal de gestão</h1>
          <p>Entre com sua conta do clube.</p>
          <LoginForm erro={erro} />
          <InstalarNoLogin />
          <a href="/forneca">
            Forneça para o CRAC <ArrowUpRight size={16} />
          </a>
        </div>
      </section>
    </main>
  );
}
