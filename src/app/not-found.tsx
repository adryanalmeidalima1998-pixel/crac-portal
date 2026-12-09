import Link from "next/link";

export const metadata = { title: "Página não encontrada" };

export default function NaoEncontrada() {
  return (
    <main className="auth">
      <div className="auth-card">
        <div className="auth-head">
          <img src="/brand/crac-escudo-256.png" alt="Escudo do CRAC" />
          <h1>Página não encontrada</h1>
          <p className="muted small">O endereço não existe ou não está disponível.</p>
        </div>
        <Link className="btn" href="/">Voltar ao início</Link>
      </div>
    </main>
  );
}
