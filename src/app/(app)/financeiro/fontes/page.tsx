import { Acervo } from "@/components/acervo";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormFonte, RateioFonte } from "@/components/fontes-forms";
import { exigirLogin } from "@/server/auth";
import { painelFontes } from "@/server/finance/fontes";
import { podeGerencial } from "@/server/finance/gerencial";
import { listarContas } from "@/server/finance/contas";
import { entidadesDoUsuario } from "@/server/entidades";
import { listarCentros, listarNaturezas } from "@/server/cadastros";
import { moeda } from "@/lib/format";
export const metadata = { title: "Fontes de recursos e fomento" };
const v = (c: number) => moeda(c / 100);
const campo = (name: string, label: string, type = "text", req = true) => (
  <label>
    {label}
    <input
      name={name}
      type={type}
      required={req}
      step={type === "number" ? "0.01" : undefined}
    />
  </label>
);
const select = (
  name: string,
  label: string,
  lista: { id: string; nome: string }[],
  vazio = false,
) => (
  <label>
    {label}
    <select name={name} required={!vazio}>
      <option value="">Selecione</option>
      {lista.map((x) => (
        <option key={x.id} value={x.id}>
          {x.nome}
        </option>
      ))}
    </select>
  </label>
);
export default async function Fontes({searchParams}:{searchParams:Promise<{entidade?:string;conta?:string;fonte?:string}>}) {
  const filtros=await searchParams;
  const u = await exigirLogin();
  if (!podeGerencial(u, "ver")) notFound();
  const [d, ents, contas, cc, nat] = await Promise.all([
    painelFontes(u),
    entidadesDoUsuario(u),
    listarContas(u),
    listarCentros(u),
    listarNaturezas(u),
  ]);
  const visiveis=d.fontes.filter(f=>(!filtros.entidade||f.entidade_id===filtros.entidade)&&(!filtros.conta||f.conta_id===filtros.conta)&&(!filtros.fonte||f.id===filtros.fonte));
  const edita = podeGerencial(u, "orcar");
  return (
    <>
      <PageHead
        titulo="Fontes de recursos e termos de fomento"
        kicker="Restrição financeira • orçamento aprovado • rastreabilidade"
      >
        <a className="btn btn-ghost" href={"/api/financeiro/fontes?"+new URLSearchParams({entidade:filtros.entidade||"",conta:filtros.conta||"",fonte:filtros.fonte||""})}>
          Exportar posição filtrada
        </a>
      </PageHead>
      <p className="alert alert-info">
        Valores vêm das origens existentes. Cronograma de desembolso não é
        caixa. Cadastre apenas instrumentos e rubricas aprovados; não há
        orçamento de exemplo. Saldo vinculado é o movimento classificado, não o
        saldo total do banco.
      </p>
      <datalist id="programas">
        {["Base", "Alto rendimento", "Outro"].map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <datalist id="gastos">
        {[
          "Remuneração",
          "Encargos",
          "Material esportivo",
          "Transporte",
          "Hospedagem",
          "Alimentação",
          "Taxas",
          "Saúde",
        ].map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <div className="stack">
        <form className="form-row card" method="get">
        <label>Entidade e CNPJ<select name="entidade" defaultValue={filtros.entidade}><option value="">Todas as autorizadas</option>{ents.map(e=><option key={e.id} value={e.id}>{e.nome_curto} · {e.cnpj||"Cadastro pendente"}</option>)}</select></label>
        <label>Conta<select name="conta" defaultValue={filtros.conta}><option value="">Todas</option>{contas.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label>Fonte<select name="fonte" defaultValue={filtros.fonte}><option value="">Todas</option>{d.fontes.map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}</select></label>
        <button className="btn">Filtrar posição</button><a href="/financeiro/fontes">Limpar</a></form>
        <p>{visiveis.length} fontes · Comprometido {v(visiveis.reduce((t,f)=>t+f.comprometido,0))} · Saldo vinculado {v(visiveis.reduce((t,f)=>t+f.saldo,0))}</p>
        {visiveis.map((f) => {
          const rs = d.rubricas.filter((r) => r.fonte_id === f.id);
          return (
            <section className="card stack" key={f.id}>
              <div className="card-head">
                <h2>
                  {f.nome} · {f.entidade} · {f.cnpj||"CNPJ pendente"}
                </h2>
                <span className="badge">{f.status}</span>
              </div>
              <p>
                {f.tipo} · {f.conta} · {f.inicio_texto} a {f.fim_texto}
              </p>
              {f.tipo === "fomento" && (
                <p className="small">
                  Saldo do extrato importado e conciliado:{" "}
                  {f.saldoExtrato === null ? "Indisponível" : v(f.saldoExtrato)}{" "}
                  · até {f.extratoUltima ?? "—"} · Diferença para saldo
                  vinculado:{" "}
                  {f.saldoExtrato === null ? "—" : v(f.saldoExtrato - f.saldo)}.
                  Importação precisa cobrir o período completo.
                </p>
              )}
              {f.numero && (
                <p>
                  Instrumento {f.numero} · {f.orgao} · {f.objeto}
                </p>
              )}
              <div className="form-row">
                {[
                  ["Cronograma", f.previsto],
                  ["Liberado comprovado", f.liberado],
                  ["Rendimentos", f.rendimentos],
                  ["Comprometido", f.comprometido],
                  ["Pago", f.realizado],
                  ["Restituído", f.restituicoes],
                  ["Saldo vinculado", f.saldo],
                  ["Movimento conciliado", f.conciliado],
                ].map(([k, x]) => (
                  <div key={String(k)} className="card">
                    <p className="small">{k}</p>
                    <strong>{v(Number(x))}</strong>
                  </div>
                ))}
              </div>
              <div className="table-wrap">
                <Acervo><table>
                  <thead>
                    <tr>
                      <th>Rubrica</th>
                      <th>Centro / Natureza</th>
                      <th>Original</th>
                      <th>Atualizado</th>
                      <th>Reservado (prévia)</th>
                      <th>Comprometido</th>
                      <th>Realizado</th>
                      <th>Limite restante</th>
                      <th>Previsto</th>
                      <th>Liberação</th>
                      <th>Rendimentos</th>
                      <th>Restituição</th>
                      <th>Movimento líquido</th>
                      <th>Conciliado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rs.map((r) => (
                      <tr key={r.id}>
                        <td>
                          {r.nome}
                          <div className="small">
                            {r.programa} · {r.gasto}
                          </div>
                        </td>
                        <td>
                          {r.centro} / {r.natureza}
                        </td>
                        <td>{moeda(Number(r.original))}</td>
                        <td>{moeda(Number(r.atualizado))}</td>
                        <td>{v(r.reservado)}</td>
                        <td>{v(r.comprometido)}</td>
                        <td>{v(r.realizado)}</td>
                        <td>
                          {v(
                            Math.round(Number(r.atualizado) * 100) -
                              r.comprometido -
                              r.realizado -
                              r.reservado,
                          )}
                        </td>
                        {[
                          r.previsto,
                          r.entrada,
                          r.juros,
                          r.devolvido,
                          r.vinculado,
                          r.conciliado,
                        ].map((x, i) => (
                          <td key={i} className="num">
                            {v(x)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table></Acervo>
                {!rs.length && (
                  <p className="small muted">Rubricas não cadastradas.</p>
                )}
              </div>
              <p className="small">
                A coluna de movimento líquido considera apenas valores
                atribuídos à rubrica. Entradas sem destinação específica ficam
                no caixa da fonte.
              </p>
              {f.comprometido > f.saldo && (
                <p className="alert alert-info">
                  Falta caixa para cobrir {v(f.comprometido - f.saldo)} dos
                  compromissos desta fonte.
                </p>
              )}
              <details>
                <summary>Regras e rastreabilidade</summary>
                <p>
                  {f.restricoes} · {f.autoridade} · {f.autorizacao_ref}
                </p>
                {f.numero && (
                  <dl>
                    {[
                      ["Fundamento validado", f.fundamento],
                      ["Plano", f.plano_trabalho],
                      ["Metas", f.metas],
                      ["Beneficiários", f.beneficiarios],
                      ["Contrapartidas", f.contrapartidas],
                      ["Responsável", f.responsavel],
                      ["Documentos", f.documento_ref],
                      ["Ato de aprovação", f.evidencia],
                      [
                        "Orçamento original",
                        moeda(Number(f.instrumento_valor)),
                      ],
                    ].map(([k, x]) => (
                      <div key={k}>
                        <dt>
                          <strong>{k}</strong>
                        </dt>
                        <dd style={{ margin: 0, overflowWrap: "anywhere" }}>
                          {x}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {rs.map((r) => (
                  <p key={r.id}>
                    {r.nome} · {r.ini} a {r.ate} · {r.evidencia} · Orçamento
                    geral do centro e natureza no período (referência
                    compartilhada){" "}
                    {r.orcamento_clube == null
                      ? "sem lançamento"
                      : moeda(Number(r.orcamento_clube))}
                  </p>
                ))}
                {d.rateios
                  .filter((x) => x.fonte_id === f.id)
                  .map((x) => (
                    <p key={x.id}>
                      {x.tipo} ·{" "}
                      {x.pedido_id ? (
                        <a href={"/compras/pedidos/" + x.pedido_id}>Pedido</a>
                      ) : x.titulo_id ? (
                        <a href={"/financeiro/titulos/" + x.titulo_id}>
                          Título
                        </a>
                      ) : (
                        x.lancamento_id
                      )}{" "}
                      · {moeda(Number(x.alocado))} · {x.evidencia}
                    </p>
                  ))}
              </details>
              {edita && !f.autoridade && f.status !== "encerrada" && (
                <details>
                  <summary>Definir autorização para alterações</summary>
                  <FormFonte
                    acao="autoridade"
                    campos={{ fonte_id: f.id }}
                    rotulo="Registrar competência do termo"
                  >
                    {select("perfil", "Perfil competente", [
                      { id: "admin", nome: "Administrador" },
                      { id: "presidencia", nome: "Presidência" },
                    ])}
                    {campo(
                      "autorizacao",
                      "Cláusula e referência à autorização",
                    )}
                  </FormFonte>
                </details>
              )}
              <details>
                <summary>Cronograma e aditivos</summary>
                {d.cronograma
                  .filter((x) => x.fonte_id === f.id)
                  .map((x) => (
                    <p key={x.id}>
                      {x.data} · {moeda(Number(x.valor))} · {x.condicao} ·{" "}
                      {x.referencia}
                    </p>
                  ))}
                {d.aditivos
                  .filter((x) => x.fonte_id === f.id)
                  .map((x) => (
                    <p key={x.id}>
                      Versão {x.versao} · {x.data} · {x.destino} ·{" "}
                      {moeda(Number(x.valor))} · {x.motivo} · {x.evidencia}
                    </p>
                  ))}
              </details>
              {edita && (
                <details>
                  <summary>Incluir parcela prevista</summary>
                  <FormFonte
                    acao="desembolso"
                    campos={{ fonte_id: f.id }}
                    rotulo="Registrar previsão"
                  >
                    <div className="form-row">
                      {select("rubrica_id", "Destinação prevista", rs, true)}
                      {campo("previsto_em", "Data", "date")}
                      {campo("valor", "Valor R$", "number")}
                      {campo("condicao", "Condição")}
                      {campo("referencia", "Referência")}
                    </div>
                  </FormFonte>
                </details>
              )}
              {edita && f.status === "rascunho" && (
                <>
                  <details>
                    <summary>Nova rubrica</summary>
                    <FormFonte
                      acao="rubrica"
                      campos={{ fonte_id: f.id }}
                      rotulo="Cadastrar rubrica"
                    >
                      <div className="form-row">
                        {campo("nome", "Rubrica")}
                        <label>
                          Programa
                          <input name="programa" list="programas" required />
                        </label>
                        <label>
                          Tipo de gasto
                          <input name="gasto" list="gastos" required />
                        </label>
                        {select(
                          "centro_id",
                          "Centro",
                          cc.filter(
                            (c) =>
                              !c.entidade_id || c.entidade_id === f.entidade_id,
                          ),
                        )}
                        {select(
                          "natureza_id",
                          "Natureza",
                          nat.filter((n) => n.tipo === "despesa"),
                        )}
                        {campo("inicio", "Início", "date")}
                        {campo("fim", "Fim", "date")}
                        {campo("valor_original", "Valor original R$", "number")}
                      </div>
                      <div className="toolbar">
                        {["pedido", "titulo", "lancamento"].map((t) => (
                          <label key={t} style={{ flexDirection: "row" }}>
                            <input type="checkbox" name="tipos" value={t} />
                            {t}
                          </label>
                        ))}
                      </div>
                      {campo(
                        "beneficiario_id",
                        "ID do parceiro permitido (opcional)",
                        "text",
                        false,
                      )}
                      {campo("evidencia", "Referência ao plano aprovado")}
                    </FormFonte>
                  </details>
                  <details>
                    <summary>Aprovar fonte e plano</summary>
                    <FormFonte
                      acao="ativar"
                      campos={{ fonte_id: f.id }}
                      rotulo="Confirmar aprovação documental"
                    >
                      {campo("evidencia", "Ato/documento de aprovação")}
                    </FormFonte>
                  </details>
                </>
              )}
              {edita && f.status === "ativa" && (
                <details>
                  <summary>Encerrar fonte</summary>
                  <FormFonte
                    acao="encerrar"
                    campos={{ fonte_id: f.id }}
                    rotulo="Registrar encerramento"
                  >
                    {campo(
                      "evidencia",
                      "Referência à comprovação de encerramento",
                    )}
                  </FormFonte>
                </details>
              )}
              {edita && f.status === "ativa" && (
                <details>
                  <summary>Remanejamento / aditivo aprovado</summary>
                  <FormFonte
                    acao="aditivo"
                    campos={{ fonte_id: f.id, chave: randomUUID() }}
                    rotulo="Registrar ato aprovado"
                  >
                    <div className="form-row">
                      {select(
                        "rubrica_de",
                        "Origem (vazio = aditivo)",
                        rs,
                        true,
                      )}
                      {select("rubrica_para", "Destino", rs)}
                      {campo("valor", "Valor R$", "number")}
                      {campo("vigencia", "Vigência", "date")}
                    </div>
                    {campo("motivo", "Justificativa")}
                    {campo("evidencia", "Ato aprovado")}
                  </FormFonte>
                </details>
              )}
            </section>
          );
        })}
        {edita && (
          <>
            <details className="card stack">
              <summary>Nova fonte / instrumento</summary>
              <FormFonte acao="criar" rotulo="Criar rascunho">
                <div className="form-row">
                  {select(
                    "entidade_id",
                    "Entidade",
                    ents.map((e) => ({ id: e.id, nome: e.nome_curto })),
                  )}
                  {campo("nome", "Identificação")}
                  {select(
                    "tipo",
                    "Tipo",
                    [
                      "proprio",
                      "patrocinio",
                      "venda",
                      "bilheteria",
                      "socio",
                      "fomento",
                      "outro",
                    ].map((id) => ({ id, nome: id })),
                  )}
                  {select(
                    "conta_id",
                    "Conta autorizada",
                    contas
                      .filter((c) => c.entidade_id)
                      .map((c) => ({
                        id: c.id,
                        nome: (c.entidade ?? "") + " · " + c.nome,
                      })),
                  )}
                  {campo("inicio", "Início", "date")}
                  {campo("fim", "Fim", "date")}
                </div>
                {campo("restricoes", "Restrições e finalidade")}
                <h3>Instrumento público (obrigatório para fomento)</h3>
                <div className="form-row">
                  {[
                    ["numero", "Número"],
                    ["orgao", "Órgão"],
                    ["fundamento", "Fundamento validado"],
                    ["objeto", "Objeto"],
                    ["plano_trabalho", "Plano de trabalho"],
                    ["metas", "Metas"],
                    ["beneficiarios", "População beneficiada"],
                    ["contrapartidas", "Contrapartidas"],
                    ["responsavel", "Responsável"],
                    ["documento_ref", "Documento"],
                  ].map(([k, l]) => (
                    <label key={k}>
                      {l}
                      <input name={k} />
                    </label>
                  ))}
                  {campo(
                    "valor_aprovado",
                    "Orçamento aprovado (R$)",
                    "number",
                    false,
                  )}
                </div>
              </FormFonte>
            </details>
            {d.adiantaveis.length > 0 && (
              <details className="card">
                <summary>Adiantamento de pedido autorizado</summary>
                <FormFonte
                  acao="adiantar"
                  campos={{ chave: randomUUID() }}
                  rotulo="Vincular título único ao pedido"
                >
                  <p>
                    O título cobre o total do pedido. Antes das notas, a baixa
                    se limita ao valor autorizado. Depois, o faturamento
                    acumulado libera o restante.
                  </p>
                  {select(
                    "pedido",
                    "Pedido",
                    d.adiantaveis.map((x) => ({
                      id: x.id,
                      nome: x.numero + " · " + moeda(Number(x.valor)),
                    })),
                  )}
                  {campo("limite", "Limite de antecipação", "number")}
                  {campo("vencimento", "Vencimento", "date")}
                  {campo("evidencia", "Autorização documental")}
                </FormFonte>
              </details>
            )}
            <section className="card stack">
              <h2>Classificar origem financeira</h2>
              <RateioFonte
                origens={d.origens}
                fontes={d.fontes}
                rubricas={d.rubricas}
              />
            </section>
          </>
        )}
        {!d.fontes.length && (
          <p className="card muted">
            Nenhuma fonte cadastrada. Confirme entidades, contas e instrumentos
            antes de ativar.
          </p>
        )}
      </div>
    </>
  );
}
