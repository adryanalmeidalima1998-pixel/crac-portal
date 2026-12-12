import { PageHead } from "@/components/ui";
import { ResolverPendencia } from "@/components/config-forms";
import { exigirConfig } from "@/server/auth";
import { pendenciasConfiguracao } from "@/server/cadastros";
import { gravacaoLiberada } from "@/server/finance/titulos";

export const metadata = { title: "Configurações" };

/** Decisões que dependem do clube, registradas como pendência até alguém resolver. */
export default async function Configuracoes() {
  await exigirConfig("pendencias");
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
            <p className="small">{p.descricao}</p><p className="small"><strong>Responsável:</strong> {p.responsavel} · <strong>Impacto:</strong> {p.impacto} · Prazo: {p.prazo??"Não acordado"}</p>
            {p.resolucao&&<p className="small muted">Decisão/andamento ({p.resolvida_por ?? "-"}): {p.resolucao}</p>}{p.formal?<><details><summary>Registrar nova versão (atual: {p.versao})</summary><ResolverPendencia chave={p.chave} versao={p.versao} prazo={p.prazo}/></details>{p.historico.length>0&&<details><summary>Histórico de decisões</summary>{p.historico.map(h=><div key={h.versao} className="small"><strong>V{h.versao} · {h.status} · {h.quando} · {h.autor}</strong><p>{h.decisao} · Evidência: {h.evidencia} · Vigência: {h.inicio??"—"} a {h.fim??"Indefinida"} · Prazo: {h.prazo??"—"}</p></div>)}</details>}</> : !p.resolvida_em&&<ResolverPendencia chave={p.chave}/>}
          </div>
        ))}
      </div>
    </>
  );
}
