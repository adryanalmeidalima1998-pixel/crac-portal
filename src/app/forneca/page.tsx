import { configurado } from "@/server/fornecedores/portal";
import { Portal } from "./portal";
export const dynamic = "force-dynamic";
export const metadata = { title: "Forneça para o CRAC" };
export default function Page() {
  return (
    <main
      style={{ maxWidth: 880, margin: "auto", padding: "clamp(16px,4vw,42px)" }}
      className="stack fornecimento"
    >
      <header className="fornecimento-capa">
        <img src="/brand/crac-escudo-256.png" alt="CRAC" width={46} />
        <h1>Forneça para o CRAC</h1>
      </header>
      {configurado() ? (
        <Portal
          pf={process.env.FORNECA_PF === "sim"}
          contato={process.env.FORNECA_PRIVACIDADE!}
        />
      ) : (
        <p className="card">O canal de pré-cadastro ainda não está aberto.</p>
      )}
      <a className="btn btn-ghost" href="/login">Acesso da equipe do clube</a>
    </main>
  );
}
