import type { Metadata } from "next";
import { GuiaInstalacaoApp } from "@/components/instalar-app";

export const metadata: Metadata = { title: "Instalar aplicativo" };

export default function InstalarPage() {
  return (
    <main className="auth">
      <section className="auth-card pwa-guia" aria-labelledby="titulo-instalacao">
        <header className="pwa-titulo">
          <img src="/app-icons/crac-192.png" alt="" width={52} height={52} />
          <div>
            <h1 id="titulo-instalacao">Instalar o Portal CRAC</h1>
            <p>Abra o portal pelo ícone do clube.</p>
          </div>
        </header>
        <GuiaInstalacaoApp />
      </section>
    </main>
  );
}
