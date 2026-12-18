import { Acervo } from "@/components/acervo";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { AtletaLink } from "@/components/atleta-link";
import { ConsumoForm, FormFis } from "@/components/fisiologia-forms";
import { data } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { exigirArea } from "@/server/auth";
import { podeSaude } from "@/server/saude/disponibilidade";
import { listarConsumos, opcoesConsumo } from "@/server/saude/consumos";

export const metadata = { title: "Materiais do DM" };
const OK: Record<string, string> = {
  criado: "Rascunho salvo. Confira e confirme para baixar o estoque.", confirmado: "Consumo confirmado: o estoque foi baixado.",
  ja: "Este consumo já estava confirmado: nada foi baixado de novo.", cancelado: "Consumo cancelado.", local: "Local do DM salvo.",
};
const STATUS: Record<string, string> = { rascunho: "badge-atencao", confirmado: "badge-ok", cancelado: "badge-muted" };

export default async function Materiais({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("dm");
  if (!podeSaude(u, "materiais")) notFound();
  const sp = await searchParams;
  const [lista, op] = await Promise.all([listarConsumos(u), opcoesConsumo(u)]);
  const hoje = hojeBR().iso;
  return (
    <>
      <PageHead titulo="Materiais do DM" kicker="Consumo no atendimento, baixando o estoque" />
      {sp.ok && OK[sp.ok] && <p className="alert alert-success">{OK[sp.ok]}</p>}
      <div className="card stack">
        <div className="card-head"><h2>Local de estoque do DM</h2></div>
        <FormFis campos={{ acao: "local_dm" }} rotulo="Salvar local" inline>
          <select name="local_id" defaultValue={op.local_padrao ?? ""} aria-label="Local do DM"><option value="" disabled>Escolha...</option>{op.locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
        </FormFis>
      </div>
      {op.locais.length && op.itens.length
        ? <ConsumoForm locais={op.locais} itens={op.itens} casos={op.casos} localPadrao={op.local_padrao} hoje={hoje} />
        : <Vazio titulo="Cadastre o local e os itens no Estoque">O consumo baixa o estoque de um local; cadastre o local do DM e os materiais em Estoque.</Vazio>}
      <div className="card stack">
        <div className="card-head"><h2>Consumos</h2></div>
        {!lista.length ? <p className="small muted">Nenhum consumo registrado.</p> : (
          <div className="table-wrap"><Acervo><table>
            <thead><tr><th>Número</th><th>Data</th><th>Local</th><th>Itens</th><th>Caso</th><th>Situação</th><th></th></tr></thead>
            <tbody>{lista.map((k) => (
              <tr key={k.id} data-numero={k.numero}>
                <td><strong>{k.numero}</strong></td><td>{data(k.data)}</td><td className="small">{k.local}</td><td className="small">{k.itens}</td><td className="small"><AtletaLink id={k.atleta_id}>{k.caso}</AtletaLink></td>
                <td><span className={`badge ${STATUS[k.status]}`}>{k.status}</span></td>
                <td>{k.status === "rascunho" && (
                  <div className="toolbar">
                    <FormFis campos={{ acao: "consumo_confirmar", id: k.id }} rotulo="Confirmar e baixar" inline confirmar={`Baixar do estoque os itens de ${k.numero}?`} />
                    <FormFis campos={{ acao: "consumo_cancelar", id: k.id }} rotulo="Cancelar" inline perigo><input name="motivo" placeholder="Motivo" required minLength={5} /></FormFis>
                  </div>
                )}</td>
              </tr>
            ))}</tbody>
          </table></Acervo></div>
        )}
      </div>
    </>
  );
}
