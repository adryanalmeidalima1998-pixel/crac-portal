import { PageHead } from "@/components/ui";
import { Acao } from "@/components/dossie";
import { exigirLogin } from "@/server/auth";
import { entidadesDoUsuario } from "@/server/entidades";
import { query } from "@/server/db";
import { textoDDL } from "@/lib/ddl";
import { podeArea } from "@/lib/permissoes";
import { notFound } from "next/navigation";
import { moeda } from "@/lib/format";
export default async function Page() {
  const u = await exigirLogin();
  if (!podeArea(u.perfil, "compras")) notFound();
  const es = await entidadesDoUsuario(u),
    ids = es.map((e) => e.id);
  const regras = await query(
    `SELECT r.*,e.nome_curto,f.nome fonte,r.inicio::text de,r.fim::text ate FROM cmp_politicas r JOIN entidades e ON e.id=r.entidade_id LEFT JOIN fin_fontes f ON f.id=r.fonte_id WHERE r.entidade_id=ANY($1::uuid[]) ORDER BY criado_em DESC`,
    [ids],
  );
  const presidente = u.perfil === "presidencia";
  const pessoas = presidente
    ? await query(
        "SELECT DISTINCT u.id,u.nome FROM usuarios u JOIN usuario_entidades e ON u.id=e.usuario_id WHERE e.entidade_id=ANY($1::uuid[]) ORDER BY 2",
        [ids],
      )
    : [];
  const fontes = presidente
    ? await query(
        "SELECT id,nome FROM fin_fontes WHERE entidade_id=ANY($1::uuid[]) AND status='ativa'",
        [ids],
      )
    : [];
  return (
    <>
      <PageHead titulo="Políticas de compra e DDL" kicker="Compras" />
      <div className="stack g56">
        <section className="card">
          <h2>Condições para o fornecedor</h2>
          <p>
            Informe a condição inteira antes da contratação. Use a versão mais
            recente que cubra a data, o valor e a fonte. A meta é obter três
            propostas.
          </p>
          {!regras.length && (
            <p className="alert alert-info">
              Aguardando definição da Presidência. A autorização fica bloqueada.
            </p>
          )}
          {regras.map((r) => (
            <article key={r.id}>
              <strong>
                {r.nome_curto} · {r.natureza} ·{" "}
                {r.fonte ?? "Sem fonte vinculada"}
              </strong>
              <p>{textoDDL(r as any)}</p>
              <p>
                {r.de} a {r.ate} · {moeda(+r.minimo)} a {moeda(+r.maximo)} ·
                mínimo de {r.propostas} propostas · {r.referencia}
              </p>
              {r.uteis && (
                <small>
                  Feriados adicionais · {r.feriados.join(", ") || "nenhum"}
                </small>
              )}
            </article>
          ))}
        </section>
        {presidente && (
          <section className="card">
            <h2>Aprovar versão</h2>
            <Acao op="politica" botao="Assinar e aprovar política">
              <div className="form-row">
                <label>
                  Entidade
                  <select name="entidade">
                    {es.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome_curto}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Tipo
                  <select name="natureza">
                    <option value="material">Material</option>
                    <option value="servico">Serviço</option>
                  </select>
                </label>
                <label>
                  Fonte
                  <select name="fonte">
                    <option value="">Sem vinculação específica</option>
                    {fontes.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-row">
                <label>
                  De
                  <input type="date" name="inicio" required />
                </label>
                <label>
                  Até
                  <input type="date" name="fim" required />
                </label>
                <label>
                  Valor mínimo
                  <input
                    type="number"
                    name="minimo"
                    min="0"
                    required
                    step="0.01"
                  />
                </label>
                <label>
                  Máximo
                  <input
                    type="number"
                    name="maximo"
                    required
                    min="0"
                    step="0.01"
                  />
                </label>
              </div>
              <div className="form-row">
                <label>
                  Mínimo de propostas
                  <select name="propostas">
                    <option>2</option>
                    <option>3</option>
                  </select>
                </label>
                <label>
                  DDL
                  <select name="dias" required defaultValue="">
                    <option value="">Definir</option>
                    <option>15</option>
                    <option>20</option>
                  </select>
                </label>
                <label>
                  Data-base
                  <select name="base">
                    <option value="apresentacao">Apresentação da nota</option>
                    <option value="aceite">Aceite fiscal</option>
                  </select>
                </label>
                <label>
                  Calendário
                  <select name="calendario">
                    <option value="corridos">Dias corridos</option>
                    <option value="uteis">Segunda a sexta</option>
                  </select>
                </label>
              </div>
              <label>
                Feriados excluídos nos dias úteis
                <input
                  name="feriados"
                  placeholder="AAAA-MM-DD separados por vírgula"
                />
              </label>
              <div className="form-row">
                {["tesoureiro", "avisar"].map((k) => (
                  <label key={k}>
                    {k === "tesoureiro"
                      ? "Tesoureiro designado"
                      : "Avisar também"}
                    <select name={k}>
                      <option value="">Nenhum</option>
                      {pessoas.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  Ato de delegação
                  <input name="delegacao" />
                </label>
              </div>
              <label>
                Ato de aprovação
                <input name="referencia" minLength={5} required />
              </label>
            </Acao>
          </section>
        )}
      </div>
    </>
  );
}
