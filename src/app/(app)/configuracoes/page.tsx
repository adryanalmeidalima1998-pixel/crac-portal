import { PageHead } from "@/components/ui";
import { ResolverPendencia } from "@/components/config-forms";
import { exigirArea } from "@/server/auth";
import { pendenciasConfiguracao } from "@/server/cadastros";
import { gravacaoLiberada } from "@/server/finance/titulos";

export const metadata = { title: "Configurações" };

/** Decisões que dependem do clube, registradas como pendência até alguém resolver. */
export default async function Configuracoes() {
  await exigirArea("usuarios", "editar");
  const lista = await pendenciasConfiguracao(false);
  return (
    <>
      <PageHead titulo="Configurações" kicker="Pendências de configuração e decisões do clube" />
      <p className="alert alert-info" style={{ marginBottom: 14 }}>
        Gravação de títulos financeiros neste ambiente: <strong>{gravacaoLiberada() ? "ligada" : "desligada (produção, aguardando definição da integração)"}</strong>.
      </p>
      <div className="stack">
        {lista.map((p) => (
          <div key={p.chave} className="card stack">
            <div className="card-head">
              <h2>{p.titulo}</h2>
              {p.resolvida_em ? <span className="badge badge-ok">Resolvida em {p.resolvida_em}</span> : <span className="badge badge-atencao">Pendente</span>}
            </div>
            <p className="small">{p.descricao}</p>
            {p.resolvida_em ? <p className="small muted">Decisão ({p.resolvida_por ?? "-"}): {p.resolucao}</p> : <ResolverPendencia chave={p.chave} />}
          </div>
        ))}
      </div>
    </>
  );
}
