import { Acervo } from "@/components/acervo";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { EnviarModelo } from "@/components/contrato-acoes";
import { CAMPOS_MODELO } from "@/lib/juridico/contratos";
import { exigirArea } from "@/server/auth";
import { listarModelos, listarTipos } from "@/server/juridico/contratos";

export const metadata = { title: "Modelos de Word" };

/** Modelos aprovados pelo jurídico (.docx com campos {entre chaves}). Sem eles, as minutas usam o de demonstração. */
export default async function Modelos() {
  const u = await exigirArea("juridico");
  if (!["juridico", "admin", "presidencia"].includes(u.perfil)) notFound();
  const [tipos, modelos] = await Promise.all([listarTipos(), listarModelos()]);
  return (
    <>
      <PageHead titulo="Modelos de Word" kicker="Os aprovados pelo jurídico substituem o modelo de demonstração" />
      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card stack">
          <h2>Modelos por tipo</h2>
          {tipos.map((t) => {
            const ms = modelos.filter((m) => m.tipo_id === t.id);
            const oficial = ms.find((m) => m.origem === "juridico" && m.ativo);
            return (
              <div key={t.id} className="req-item">
                <div className="toolbar" style={{ justifyContent: "space-between" }}>
                  <strong>{t.nome}</strong>
                  {oficial ? <span className="badge badge-ok">Modelo do jurídico v{oficial.versao}</span> : <span className="badge badge-atencao">Usando demonstração</span>}
                </div>
                <div className="small">
                  <a href={`/api/juridico/modelos/demo-${t.codigo}`}>Baixar modelo de demonstração</a> (ponto de partida com todos os campos)
                  {ms.filter((m) => m.origem === "juridico").map((m) => <div key={m.id}>v{m.versao} · <a href={`/api/juridico/modelos/${m.id}`}>{m.nome}</a> · {m.usuario ?? "-"} em {m.quando}{m.ativo ? " · em uso" : ""}</div>)}
                </div>
              </div>
            );
          })}
        </div>
        <div className="card stack">
          <h2>Enviar modelo aprovado</h2>
          {u.perfil === "juridico" || u.perfil === "admin" ? <EnviarModelo tipos={tipos} /> : <p className="small muted">Só o jurídico envia modelos.</p>}
          <p className="small muted">O portal confere o arquivo antes de aceitar: campos mal escritos ou repetições sem fechamento são recusados. A versão anterior fica guardada.</p>
        </div>
      </div>
      <div className="card table-wrap">
        <div className="card-head"><h2>Campos disponíveis</h2><span className="card-note">Escreva no Word entre chaves, ex.: {"{numero}"}</span></div>
        <Acervo><table>
          <thead><tr><th>Campo</th><th>O que entra</th></tr></thead>
          <tbody>{CAMPOS_MODELO.map(([c, d]) => <tr key={c}><td><code>{c.includes("...") ? `{${c.split(" ... ")[0]}} ... {${c.split(" ... ")[1]}}` : `{${c}}`}</code></td><td className="small">{d}</td></tr>)}</tbody>
        </table></Acervo>
      </div>
    </>
  );
}
