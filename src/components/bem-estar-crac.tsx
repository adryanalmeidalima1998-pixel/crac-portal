import { Acervo } from "@/components/acervo";
import { FAIXAS } from "@/lib/fisiologia/regras";
import { data } from "@/lib/format";
import { DOMINIOS_CRAC, type ProntidaoCrac } from "@/lib/fisiologia/formulario-crac";

export function RespostasPreCrac({ p }: { p: ProntidaoCrac }) {
  return (
    <div className="small">
      <ul style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", listStyle: "none", margin: 0, padding: 0 }}>
        {DOMINIOS_CRAC.map(([chave, label]) => (
          <li key={chave}><strong>{label}</strong> {p[chave] === null ? "—" : `${p[chave]}/5`}</li>
        ))}
      </ul>
      <div style={{ marginTop: 4 }}>
        {p.urina !== null && <span style={{ marginRight: 12 }}>Cor da urina {p.urina}/8</span>}
        {p.temDor === false ? <span>Sem dor localizada</span> : p.temDor && (
          <span><strong>Dor localizada</strong> {p.locais.length ? p.locais.join(", ") : "Local pendente"}</span>
        )}
      </div>
    </div>
  );
}

type ResumoBemEstar = Awaited<ReturnType<typeof import("@/server/fisiologia/bemestar").bemEstarDoAtleta>>;

export function HistoricoBemEstar({ linhas, detalhe }: { linhas: ResumoBemEstar; detalhe: boolean }) {
  if (!linhas.length) return <p className="small muted">Sem respostas nos últimos 28 dias.</p>;
  return (
    <div className="table-wrap"><Acervo><table>
      <thead><tr><th>Data</th><th>Prontidão</th><th className="num">PSE</th><th className="num">Minutos</th>
        <th className="num">Carga (UA)</th>{detalhe && <th>Detalhes do pré</th>}</tr></thead>
      <tbody>{linhas.map((l) => (
        <tr key={l.data}>
          <td>{data(l.data)}
            {detalhe && l.horaPre && <div className="small muted">Pré · {l.horaPre}</div>}
            {detalhe && l.horaPos && <div className="small muted">Pós · {l.horaPos}</div>}
          </td>
          <td>{l.faixa && l.nota != null
            ? <span className={`disp faixa-${l.faixa}`}>{FAIXAS[l.faixa]} · {Math.round(l.nota * 100)}%</span>
            : "—"}</td>
          <td className="num">{l.pse ?? "—"}</td><td className="num">{l.minutos ?? "—"}</td><td className="num">{l.carga ?? "—"}</td>
          {detalhe && <td>{l.crac ? <RespostasPreCrac p={l.crac} /> : l.dor_local || (l.dor != null ? `Dor ${l.dor}/10` : "—")}</td>}
        </tr>
      ))}</tbody>
    </table></Acervo></div>
  );
}
