import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { data, moeda } from "@/lib/format";
import { ESPECIES, STATUS_CONTRATO } from "@/lib/juridico/contratos";
import type { LinhaContrato } from "@/server/juridico/contratos";

const ATIV: Record<string, { nome: string; badge: string }> = {
  nao_ativado: { nome: "Não ativado", badge: "badge-muted" }, ativado: { nome: "Ativado", badge: "badge-ok" },
  pendente_integracao: { nome: "Pendente da integração", badge: "badge-atencao" }, sem_financeiro: { nome: "Sem financeiro", badge: "badge-muted" },
};

/** Tabela de contratos e minutas (usada em Minutas, Contratos e nos atalhos de Comercial, Patrimônio e Futebol). */
export function ContratosTabela({ lista }: { lista: LinhaContrato[] }) {
  return (
    <div className="card table-wrap">
      <Acervo><table>
        <thead><tr><th>Nº</th><th>Tipo</th><th>Parte</th><th>Vigência</th><th>Situação</th><th>Financeiro</th><th>Próx. vencimento</th><th className="num">Valor</th></tr></thead>
        <tbody>
          {lista.map((c) => (
            <tr key={c.id}>
              <td style={{ whiteSpace: "nowrap" }}>
                <Link href={`/juridico/contratos/${c.id}`}><strong>{c.numero}</strong></Link>
                <div className="small muted">{ESPECIES[c.especie]}{c.versao_atual ? ` · v${c.versao_atual}` : ""}</div>
              </td>
              <td className="small">{c.tipo}</td>
              <td className="ellipsis">{c.parte ?? "-"}<div className="small muted ellipsis">{c.objeto}</div></td>
              <td className="small" style={{ whiteSpace: "nowrap" }}>{data(c.vigencia_inicio)}<br />{c.vigencia_fim ? `a ${data(c.vigencia_fim)}` : "indeterminado"}</td>
              <td><span className={`badge ${STATUS_CONTRATO[c.situacao].badge}`}>{STATUS_CONTRATO[c.situacao].nome}</span></td>
              <td>{c.especie === "contrato" ? <span className={`badge ${ATIV[c.ativacao_situacao].badge}`}>{ATIV[c.ativacao_situacao].nome}</span> : "-"}{c.titulo_numero && <div className="small muted">{c.titulo_numero}</div>}</td>
              <td className="small">{c.proximo_vencimento ? data(c.proximo_vencimento) : "-"}{c.em_aberto ? <div className="muted">{moeda(c.em_aberto)} em aberto</div> : null}</td>
              <td className="num">{moeda(c.valor_total)}</td>
            </tr>
          ))}
        </tbody>
      </table></Acervo>
    </div>
  );
}
