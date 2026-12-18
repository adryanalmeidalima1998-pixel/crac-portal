import { Acervo } from "@/components/acervo";
import { PageHead } from "@/components/ui";
import { Acao, Arquivo, Digitalizar, Tributos } from "@/components/dossie";
import { exigirLogin } from "@/server/auth";
import { TIPOS_DOCUMENTO } from "@/lib/estoque/regras";
import { entidadesDoUsuario, idsEntidades } from "@/server/entidades";
import { query } from "@/server/db";
import { fiscal, urlPrivada } from "@/server/fiscal/arquivos";
import { notFound } from "next/navigation";
import { moeda } from "@/lib/format";
import Link from "next/link";
import { textoDDL } from "@/lib/ddl";

export default async function Central({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; estado?: string }>;
}) {
  const u = await exigirLogin();
  if (!fiscal(u)) notFound();
  const { id, estado } = await searchParams;
  const docs = await query(
    `SELECT d.*,a.nome,e.nome_curto,a.documento,e.cnpj,p.numero pc,p.regra,d.due::text venc,d.data_emissao::text emissao,d.apresentacao::text entrada,
 (SELECT count(*)::int FROM fin_dossie WHERE documento_id=d.id AND finalidade='original') originais,
 (SELECT dados->>'motivo' FROM fin_pareceres WHERE documento_id=d.id AND evento='pendencia' ORDER BY id DESC LIMIT 1) alerta
 FROM fin_documentos_fiscais d JOIN parceiros a ON a.id=d.fornecedor_id JOIN entidades e ON e.id=d.entidade_id
 LEFT JOIN cmp_pedidos p ON p.id=(SELECT pedido_id FROM cmp_recebimentos WHERE documento_fiscal_id=d.id AND status='confirmado' LIMIT 1)
 WHERE d.entidade_id=ANY($1::uuid[]) AND NOT EXISTS(SELECT 1 FROM fin_reembolsos re WHERE re.documento=d.id) AND d.estado<>'legado' ORDER BY d.estado='pendente' DESC,d.criado_em DESC`,
    [await idsEntidades(u)],
  );
  const x = docs.find((d) => d.id === id);
  if (id && !x) notFound();
  const falhas = (d: (typeof docs)[number]) =>
    [
      !d.pc && "Sem entrega ativa",
      !d.cnpj && "Entidade sem CNPJ",
      !d.documento && "Emissor sem identificação",
      !d.originais && "Sem original",
      d.estado === "pendente" && (d.alerta || "Revisão fiscal pendente"),
      d.estado === "cancelado" && "Cancelamento",
    ]
      .filter(Boolean)
      .join(" · ");
  if (!x) {
    const entidades = await entidadesDoUsuario(u);
    const parceiros = await query(
      "SELECT id,nome FROM parceiros WHERE ativo AND documento IS NOT NULL ORDER BY nome",
    );
    return (
      <>
        <PageHead titulo="Central fiscal" kicker="Financeiro" />
        <section className="card g56">
          <details>
            <summary>Receber documento para triagem</summary>
            <p>
              O protocolo permite arquivar a nota, o RPA ou o comprovante antes
              de localizar a entrega. A triagem não gera título. Se já houve
              recebimento, abra o documento na lista.
            </p>
            <Acao op="entrada" botao="Registrar para revisão">
              <div className="form-row">
                <label>
                  Entidade
                  <select name="entidade" required>
                    {entidades.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome_curto}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Emissor
                  <select name="fornecedor" required defaultValue="">
                    <option value="">Selecione</option>
                    {parceiros.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Documento
                  <select name="tipo">
                    {Object.entries(TIPOS_DOCUMENTO).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-row">
                <label>
                  Número
                  <input name="numero" maxLength={20} required />
                </label>
                <label>
                  Série
                  <input name="serie" maxLength={5} />
                </label>
                <label>
                  Município / UF
                  <input name="municipio" required />
                </label>
                <label>
                  Total antes de retenções
                  <input
                    type="number"
                    name="valor_total"
                    min=".01"
                    step=".01"
                    required
                  />
                </label>
              </div>
              <div className="form-row">
                <label>
                  Emissão
                  <input type="date" name="data_emissao" required />
                </label>
                <label>
                  Apresentação
                  <input type="date" name="apresentacao" required />
                </label>
                <label>
                  Chave da NF-e
                  <input name="chave_acesso" maxLength={54} />
                </label>
              </div>
              <label>
                Origem e referência do processo
                <input name="referencia" required maxLength={400} />
              </label>
            </Acao>
          </details>
          <div className="card-head">
            <h2>Inconsistências e pendências</h2>
            <span className="card-note">
              {docs.filter((d) => d.estado === "pendente").length} para conferir
            </span>
          </div>
          <nav className="toolbar">
            {["todos", "pendente", "conferido", "fechado", "cancelado"].map(
              (k) => (
                <Link
                  key={k}
                  className={
                    "btn btn-sm " +
                    ((estado ?? "todos") === k ? "" : "btn-ghost")
                  }
                  href={"?estado=" + k}
                >
                  {k[0].toUpperCase() + k.slice(1)}
                </Link>
              ),
            )}
          </nav>
          <div className="table-wrap">
            <Acervo><table>
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Fornecedor</th>
                  <th>Pedido</th>
                  <th className="num">Valor</th>
                  <th>Situação</th>
                  <th>Conferência</th>
                </tr>
              </thead>
              <tbody>
                {docs
                  .filter(
                    (d) => !estado || estado === "todos" || d.estado === estado,
                  )
                  .map((d) => (
                    <tr key={d.id}>
                      <td>
                        <Link href={"?id=" + d.id}>
                          {d.tipo.toUpperCase()} {d.numero}
                        </Link>
                      </td>
                      <td>
                        {d.nome}
                        <div className="small">{d.nome_curto}</div>
                      </td>
                      <td>{d.pc ?? "—"}</td>
                      <td className="num">{moeda(+d.valor_total)}</td>
                      <td>{d.estado}</td>
                      <td>{falhas(d) || "Conferido"}</td>
                    </tr>
                  ))}
              </tbody>
            </table></Acervo>
          </div>
          {!docs.length && (
            <article>
              <strong>Nenhum documento recebido</strong>
              <p>
                Registre a entrega ou o aceite de serviço no pedido autorizado.
                O documento ficará aqui até a revisão pelo Financeiro.
              </p>
              <Link href="/compras/pedidos">Consultar pedidos</Link>
            </article>
          )}
        </section>
      </>
    );
  }
  const arqs = await query<{
    id: string;
    nome: string;
    hash: string;
    finalidade: string;
    extracao: any;
  }>(
    "SELECT id,nome,hash,finalidade,extracao FROM fin_dossie WHERE documento_id=$1 ORDER BY criado_em DESC",
    [id],
  );
  const xml = arqs.find(
    (a) => a.extracao?.tipo === "xml" && a.finalidade === "original",
  )?.extracao;
  const linhas = await query(
    `SELECT i.descricao,l.quantidade,i.unidade,round(i.valor_total*l.quantidade/i.quantidade,2) valor FROM cmp_recebimento_itens l JOIN cmp_recebimentos r ON r.id=l.recebimento_id JOIN cmp_pedido_itens i ON i.id=l.pedido_item_id WHERE r.documento_fiscal_id=$1 AND r.status='confirmado' ORDER BY i.ordem`,
    [id],
  );
  const hist = await query(
    "SELECT h.evento,h.dados,h.criado_em::date::text dia,u.nome FROM fin_pareceres h JOIN usuarios u ON u.id=h.usuario_id WHERE documento_id=$1 ORDER BY h.id DESC",
    [id],
  );
  const orgaos = await query<{ id: string; nome: string }>(
    "SELECT id,nome FROM parceiros WHERE ativo AND id<>$1 ORDER BY nome",
    [x.fornecedor_id],
  );
  const matrizes = await query(
    "SELECT *,inicio::text de,fim::text ate FROM fin_matriz_fiscal WHERE entidade_id=$1 AND natureza_id=$2 AND beneficiario=$3 AND municipio=$4 ORDER BY criado_em DESC",
    [x.entidade_id, x.natureza_id, x.fornecedor_id, x.municipio],
  );
  const titulos = await query(
    `SELECT t.id,t.numero,t.descricao,t.valor_total,t.cancelado_em,p.vencimento::text vence,(SELECT coalesce(sum(valor),0) FROM fin_baixas WHERE parcela_id=p.id AND estornada_em IS NULL) pago FROM fin_titulos t JOIN fin_parcelas p ON p.titulo_id=t.id WHERE origem_tipo='documento_fiscal' AND split_part(origem_id,'#',1)=$1`,
    [id],
  );
  const pend = x.estado === "pendente";
  return (
    <>
      <PageHead
        titulo={x.tipo.toUpperCase() + " " + x.numero + " · " + x.nome}
        kicker="Conferência documental"
      >
        <Link className="btn btn-ghost" href="/financeiro/fiscal">
          Voltar à central
        </Link>
      </PageHead>
      <div className="stack g56">
        <section className="card">
          <div className="card-head">
            <h2>
              {x.pc ?? "Sem entrega confirmada"} · {x.estado}
            </h2>
            <strong>{moeda(+x.valor_total)}</strong>
          </div>
          <p>
            {x.nome_curto} · {x.cnpj} / Emissor {x.documento} · {x.municipio}
          </p>
          <p>
            Emissão {x.emissao} · Apresentação {x.entrada} ·{" "}
            {x.regra && textoDDL(x.regra)}
          </p>
          {linhas.map((l, i) => (
            <p key={i}>
              {l.descricao} · {+l.quantidade} {l.unidade} · {moeda(+l.valor)}
            </p>
          ))}
          {falhas(x) && <p className="alert alert-info">{falhas(x)}</p>}
          {titulos.map((t) => (
            <article key={t.id}>
              <Link href={"/financeiro/titulos/" + t.id}>
                {t.numero} · {t.descricao}
              </Link>
              <p>
                {moeda(+t.valor_total)} · vencimento {t.vence} ·{" "}
                {t.cancelado_em ? "Cancelado" : "Baixado " + moeda(+t.pago)}
              </p>
            </article>
          ))}
        </section>
        <section className="card">
          <h2>Arquivos privados</h2>
          {arqs.map((a) => (
            <article key={a.id}>
              <a href={urlPrivada(a.id, u.id)}>{a.nome}</a> · {a.finalidade}
              <p className="small">SHA-256 · {a.hash}</p>
              {a.finalidade === "comprovante" && (
                <p>
                  Código para baixa · <code>{a.id}</code>
                </p>
              )}
              {a.extracao && (
                <details open>
                  <summary>
                    Leitura de {a.extracao.tipo.toUpperCase()} · confirmar no
                    original
                  </summary>
                  {a.extracao.ambiguos?.length > 0 && (
                    <p className="alert alert-error">
                      Ambiguidade · {a.extracao.ambiguos.join(", ")}
                    </p>
                  )}
                  {a.extracao.campos?.map((campo: any, i: number) => (
                    <p
                      key={i}
                      className={
                        campo.confianca < 85 ? "alert alert-error" : ""
                      }
                    >
                      {campo.rotulo} · {campo.valor} · confiança{" "}
                      {campo.confianca.toFixed(1)}%
                    </p>
                  ))}
                  <dl className="dados56">
                    {Object.entries(a.extracao)
                      .filter(([k, v]) => k !== "campos" && v != null)
                      .map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>
                            {typeof v === "object"
                              ? JSON.stringify(v)
                              : String(v)}
                          </dd>
                        </div>
                      ))}
                  </dl>
                </details>
              )}
            </article>
          ))}
          {x.estado !== "cancelado" && <Arquivo id={x.id} />}
          {pend && <Digitalizar id={x.id} />}
        </section>
        {pend && x.pc && (
          <section className="card">
            <h2>Conferência do Financeiro</h2>
            <p>
              Revise o documento na fonte autorizada. Registre as hipóteses
              avaliadas e o respectivo fundamento. Nenhuma alíquota é presumida.
            </p>
            {u.id === process.env.CONTABILIDADE_USUARIO && (
              <details>
                <summary>Aprovar matriz contábil para este escopo</summary>
                <Acao op="matriz" botao="Aprovar matriz">
                  {Object.entries({
                    entidade: x.entidade_id,
                    natureza: x.natureza_id,
                    municipio: x.municipio,
                    beneficiario: x.fornecedor_id,
                  }).map(([k, v]) => (
                    <input key={k} type="hidden" name={k} value={v} />
                  ))}
                  <div className="form-row">
                    <label>
                      Regime
                      <input name="regime" required />
                    </label>
                    <label>
                      De
                      <input name="inicio" type="date" required />
                    </label>
                    <label>
                      Até
                      <input name="fim" type="date" required />
                    </label>
                  </div>
                  <label>
                    Regra e referência
                    <textarea name="regra" required />
                  </label>
                </Acao>
              </details>
            )}
            <Acao op="conferir" id={x.id} botao="Conferir e gerar obrigações">
              <div className="form-row">
                <label>
                  CNPJ emissor
                  <input
                    name="emitente"
                    required
                    defaultValue={xml?.emitente ?? ""}
                  />
                </label>
                <label>
                  CNPJ tomador
                  <input
                    name="tomador"
                    required
                    defaultValue={xml?.tomador ?? ""}
                  />
                </label>
                <label>
                  Município e UF
                  <input name="municipio" required defaultValue={x.municipio} />
                </label>
              </div>
              <div className="form-row">
                <label>
                  Número
                  <input
                    name="numero"
                    defaultValue={xml?.numero ?? x.numero}
                    required
                  />
                </label>
                <label>
                  Série
                  <input name="serie" defaultValue={xml?.serie ?? x.serie} />
                </label>
                <label>
                  Competência
                  <input
                    name="competencia"
                    type="date"
                    required
                    defaultValue={xml?.competencia?.slice(0, 10)}
                  />
                </label>
                <label>
                  Regime
                  <input name="regime" required />
                </label>
              </div>
              <label>
                Número do contrato vinculado, se houver
                <input name="contrato" />
              </label>
              <label>
                Descrição e referência contratual
                <input
                  required
                  name="descricao"
                  defaultValue={xml?.descricao ?? ""}
                />
              </label>
              <div className="form-row">
                <label>
                  Bruto (R$)
                  <input
                    type="number"
                    step=".01"
                    min="0"
                    required
                    name="bruto"
                    defaultValue={xml?.bruto}
                  />
                </label>
                <label>
                  Desconto (R$)
                  <input
                    type="number"
                    step=".01"
                    required
                    name="desconto"
                    defaultValue={xml?.desconto ?? 0}
                  />
                </label>
                <label>
                  Matriz
                  <select name="matriz">
                    <option value="">Conferência manual</option>
                    {matrizes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.regime} · {r.de} a {r.ate} · {r.regra}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Tributos
                orgaos={orgaos}
                guias={arqs
                  .filter((a) => a.finalidade === "guia")
                  .map((a) => ({ id: a.id, nome: a.nome }))}
              />
              <label>
                Fonte consultada e conclusão da revisão manual
                <textarea name="ateste" minLength={8} required />
              </label>
              <div>
                {[
                  ["legivel", "Resolvi as ambiguidades no original"],
                  ["ativa", "Conferi autenticidade e ausência de cancelamento"],
                  [
                    "itens",
                    "Conferi pedido, itens, quantidades, valores e datas",
                  ],
                ].map(([k, v]) => (
                  <label className="check56" key={k}>
                    <input type="checkbox" required name={k} />
                    {v}
                  </label>
                ))}
              </div>
            </Acao>
          </section>
        )}
        <section className="card">
          <h2>Histórico e ajustes</h2>
          {hist.map((h, i) => (
            <details key={i}>
              <summary>
                {h.dia} · {h.evento} · {h.nome}
              </summary>
              <pre>{JSON.stringify(h.dados, null, 2)}</pre>
            </details>
          ))}
          {[
            "pendencia",
            "retificacao",
            "reclassificacao",
            ...(x.estado === "conferido" ? ["fechar"] : []),
            ...(["pendente", "conferido"].includes(x.estado)
              ? ["cancelar"]
              : []),
          ].map((op) => (
            <details key={op}>
              <summary>
                {
                  (
                    {
                      pendencia: "Apontar pendência",
                      retificacao: "Registrar procedimento de retificação",
                      reclassificacao: "Registrar reclassificação proposta",
                      fechar: "Fechar documento",
                      cancelar: "Cancelar documento e títulos sem baixa",
                    } as Record<string, string>
                  )[op]
                }
              </summary>
              <Acao op={op} id={x.id} botao="Confirmar registro">
                <label>
                  Justificativa, evidência e procedimento
                  <textarea
                    name="motivo"
                    maxLength={450}
                    minLength={8}
                    required
                  />
                </label>
                <label>
                  Competência de ajuste, se aplicável
                  <input name="competenciaDestino" type="date" />
                </label>
              </Acao>
            </details>
          ))}
        </section>
      </div>
    </>
  );
}
