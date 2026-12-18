import { Acervo } from "@/components/acervo";
import { FormCfg } from "@/components/config-forms";
import { PageHead } from "@/components/ui";
import { data } from "@/lib/format";
import { exigirConfig } from "@/server/auth";
import { listarTemporadas } from "@/server/configuracao";

export const metadata = { title: "Temporadas" };

/** Temporadas do clube: a atual é o padrão do seletor no futebol e no comercial e a sugestão nos títulos. */
export default async function Temporadas() {
  await exigirConfig("temporadas");
  const lista = await listarTemporadas();
  const prox = (lista[0]?.ano ?? new Date().getFullYear()) + 1;
  return (
    <>
      <PageHead titulo="Temporadas" kicker="A temporada atual é o padrão do futebol, do comercial e dos títulos" />
      <div className="grid grid-2">
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Temporada</th><th>Período</th><th>Situação</th><th>Alterar</th></tr></thead>
            <tbody>
              {lista.map((t) => (
                <tr key={t.ano}>
                  <td><b>{t.ano}</b><div className="small muted">{t.nome}</div></td>
                  <td>{data(t.inicio)} a {data(t.fim)}</td>
                  <td>{t.atual ? <span className="badge badge-ok">Atual</span> : <span className="badge badge-muted">-</span>}</td>
                  <td>
                    {!t.atual && <FormCfg campos={{ acao: "temporada", ano: String(t.ano), nome: t.nome, inicio: t.inicio, fim: t.fim, atual: "on" }} rotulo="Tornar atual" inline />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
        <div className="card">
          <div className="card-head"><h2>Nova temporada ou ajuste</h2><span className="card-note">Mesmo ano atualiza a existente</span></div>
          <FormCfg campos={{ acao: "temporada" }} rotulo="Salvar temporada">
            <div className="form-row">
              <label>Ano<input name="ano" inputMode="numeric" required defaultValue={prox} /></label>
              <label>Nome<input name="nome" required maxLength={60} defaultValue={`Temporada ${prox}`} /></label>
            </div>
            <div className="form-row">
              <label>Início<input type="date" name="inicio" required defaultValue={`${prox - 1}-11-01`} /></label>
              <label>Fim<input type="date" name="fim" required defaultValue={`${prox}-10-31`} /></label>
            </div>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><input type="checkbox" name="atual" /> Passa a ser a temporada atual</label>
          </FormCfg>
        </div>
      </div>
    </>
  );
}
