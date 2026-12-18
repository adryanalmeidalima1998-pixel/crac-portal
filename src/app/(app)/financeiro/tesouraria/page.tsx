import { Acervo } from "@/components/acervo";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHead, uuidOuNull } from "@/components/ui";
import { Fluxo, Campo as F } from "@/components/fluxo";
import { FilaBanco } from "@/components/tesouraria";
import { exigirUsuario } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { query, transaction } from "@/server/db";
import { abrir, hoje, link } from "@/server/governanca/base";
import { data, moeda } from "@/lib/format";
import { rateiosTitulo } from "@/server/finance/fontes";
import { gravacaoLiberada } from "@/server/finance/titulos";
function Fator() {
  return (
    <>
      <F n="senha" t="password" l="Senha pessoal" />
      <F n="otp" l="Código do autenticador" />
    </>
  );
}
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ titulo?: string; banco?: string }>;
}) {
  const u = await exigirUsuario(),
    op = u.perfil !== "presidencia";
  if (!["admin", "financeiro", "presidencia"].includes(u.perfil)) notFound();
  const sp = await searchParams,
    tid = uuidOuNull(sp.titulo),
    es = await idsEntidades(u);
  const entidades = await query(
    "SELECT id,nome_curto FROM entidades WHERE id=ANY($1::uuid[])",
    [es],
  );
  const parceiros = op
    ? await query("SELECT id,nome FROM parceiros WHERE ativo ORDER BY nome")
    : [];
  const bancos = await query(
    "SELECT d.*,p.nome FROM fin_destinos d JOIN parceiros p ON p.id=d.parceiro WHERE d.entidade=ANY($1::uuid[]) AND d.estado<>'substituido' ORDER BY d.criado DESC",
    [es],
  );
  const detalhes = bancos.find((x) => x.id === sp.banco);
  if (detalhes)
    await query(
      "INSERT INTO gov_eventos(entidade,area,alvo,acao,autor,dados) VALUES($1,'banco',$2,'consulta de titularidade',$3,'{}')",
      [detalhes.entidade, detalhes.id, u.id],
    );
  const info =
    detalhes && JSON.parse(abrir(detalhes.dados, detalhes.hash).toString());
  const correcoes = await query(
    "SELECT * FROM fin_correcoes WHERE entidade=ANY($1::uuid[]) AND situacao='rascunho'",
    [es],
  );
  const contas = await query(
    "SELECT * FROM fin_caixa_contas WHERE entidade_id=ANY($1::uuid[]) AND ativo AND verificada_em IS NOT NULL",
    [es],
  );
  const ps = await query(
    `SELECT t.id,t.entidade_id,t.parceiro_id,t.numero,t.descricao,t.valor_total,t.origem_tipo,t.origem_id,p.nome,b.vencimento::text dia,b.numero n,b.id parcela,b.valor-coalesce((SELECT sum(valor) FROM fin_baixas WHERE parcela_id=b.id AND estornada_em IS NULL),0) saldo,a.id aut,a.estado,a.destino,a.justificativa,a.valor,a.juros,a.multa,a.desconto,a.forma,c.nome conta,d.revisao->'calculo' calculo,d.id doc
FROM fin_titulos t JOIN parceiros p ON p.id=t.parceiro_id JOIN fin_parcelas b ON b.titulo_id=t.id LEFT JOIN fin_autorizacoes a ON a.parcela=b.id AND a.estado IN('autorizada','pendente') LEFT JOIN contas c ON c.id=a.conta LEFT JOIN fin_documentos_fiscais d ON t.origem_tipo='documento_fiscal' AND d.id::text=split_part(t.origem_id,'#',1)
WHERE t.tipo='pagar' AND t.cancelado_em IS NULL AND t.entidade_id=ANY($1::uuid[]) AND ($2::uuid IS NULL OR t.id=$2) ORDER BY b.vencimento`,
    [es, tid],
  );
  const rs =
    tid && ps.length ? await transaction((c) => rateiosTitulo(c, tid)) : [];
  const saldos = await query(
    `SELECT f.nome,r.nome rubrica,coalesce(sum(CASE WHEN m.tipo IN ('liberacao','rendimento') THEN m.valor ELSE -m.valor END),0) caixa FROM fin_fonte_rateios a JOIN fin_fontes f ON f.id=a.fonte_id LEFT JOIN fin_rubricas r ON r.id=a.rubrica_id LEFT JOIN fin_movimento_fonte m ON m.fonte_id=f.id AND (r.id IS NULL OR m.rubrica=r.id) WHERE a.id=ANY($1::uuid[]) GROUP BY a.id,f.nome,r.nome`,
    [rs.map((x) => x.id)],
  );
  const anteriores = await query(
    "SELECT a.id,a.nome,g.alvo FROM gov_eventos g JOIN gov_arquivos a ON a.id::text=g.dados->>'id' WHERE g.acao='comprovante' AND g.autor=$1 AND g.alvo=ANY($2::uuid[]) AND a.finalidade='pagamento'",
    [u.id, ps.map((x) => x.aut).filter(Boolean)],
  );
  const provas = await query(
    "SELECT id,nome FROM fin_dossie WHERE documento_id=$1 AND finalidade='comprovante' AND NOT EXISTS(SELECT 1 FROM fin_provas WHERE arquivo=fin_dossie.id)",
    [ps[0]?.doc ?? null],
  );
  return (
    <main className="stack dossies">
      <PageHead titulo="Tesouraria" kicker="Contas a pagar e titularidade" />
      <p>
        O pagamento acontece no banco. Registre a baixa somente após conferir a
        liquidação.
      </p>
      {!gravacaoLiberada() && (
        <p className="alert alert-info">
          Baixas desativadas até a aprovação do canal oficial.
        </p>
      )}
      <FilaBanco u={u} />
      <section className="card">
        <h2>
          {tid ? (
            <Link href="/financeiro/tesouraria">Todas as parcelas</Link>
          ) : (
            "Parcelas em aberto"
          )}
        </h2>
        {!ps.some((x) => +x.saldo > 0) && (
          <p>Sem parcelas pendentes neste recorte.</p>
        )}
        <Acervo lista grade={!tid} nome="parcelas">
        {ps
          .filter((x) => +x.saldo > 0)
          .map((x) => {
            const d = bancos.find(
              (b) =>
                b.entidade === x.entidade_id && b.parceiro === x.parceiro_id,
            );
            return !tid ? (
              <Link
                className="parcela-link"
                key={x.parcela}
                href={"?titulo=" + x.id}
              >
                <span>
                  {x.nome}
                  <small>
                    {data(x.dia)} · {x.numero}/{x.n}
                  </small>
                </span>
                <b>{moeda(+x.saldo)}</b>
              </Link>
            ) : (
              <article key={x.parcela}>
                <h3>
                  {x.nome} · {x.numero}/{x.n}
                </h3>
                <p>
                  {x.descricao} · {data(x.dia)} · Saldo {moeda(+x.saldo)}
                </p>
                <Link href={"/financeiro/titulos/" + x.id}>
                  Título de {moeda(+x.valor_total)}
                </Link>
                {x.calculo && (
                  <p>
                    Bruto {moeda(x.calculo.bruto / 100)} · Retido{" "}
                    {moeda(x.calculo.retido / 100)} · Líquido{" "}
                    {moeda(x.calculo.liquido / 100)} ·{" "}
                    <Link href="/financeiro/fiscal">
                      Documentos e comprovantes
                    </Link>
                  </p>
                )}
                {saldos.length ? (
                  saldos.map((r, i) => (
                    <p key={i}>
                      {r.nome} · {r.rubrica} · Caixa vinculado {moeda(+r.caixa)}
                    </p>
                  ))
                ) : (
                  <p>
                    Sem fonte classificada. Verifique a origem antes de
                    autorizar.
                  </p>
                )}
                {contas
                  .filter((c) => c.entidade_id === x.entidade_id)
                  .map((c) => (
                    <p key={c.id}>
                      {c.nome} · Conciliado{" "}
                      {c.conciliado === null
                        ? "sem saldo inicial validado"
                        : moeda(+c.conciliado)}{" "}
                      · {c.pendentes} pendências
                    </p>
                  ))}
                {d && (
                  <Link
                    href={"?titulo=" + tid + "&banco=" + d.id + "#destinos"}
                  >
                    {d.mascara} · {d.estado}
                  </Link>
                )}
                {!d || d.estado !== "validado" ? (
                  <p role="alert">Aguardando comprovação de titularidade.</p>
                ) : x.aut ? (
                  <>
                    <p>
                      {x.justificativa} · {x.conta} · {x.forma} · Principal{" "}
                      {moeda(+x.valor)} + juros {moeda(+x.juros)} + multa{" "}
                      {moeda(+x.multa)} − desconto {moeda(+x.desconto)} ={" "}
                      <b>
                        {moeda(+x.valor + +x.juros + +x.multa - x.desconto)}
                      </b>
                    </p>
                    {!op ? (
                      <Fluxo op="decidir" id={x.aut} botao="Registrar decisão">
                        <F n="motivo" l="Fundamentação" />
                        <F
                          n="decisao"
                          l="Decisão"
                          o={
                            x.estado === "pendente"
                              ? [
                                  ["sim", "Autorizar"],
                                  ["nao", "Negar"],
                                ]
                              : [["nao", "Revogar"]]
                          }
                        />
                        <Fator />
                      </Fluxo>
                    ) : x.estado === "autorizada" && gravacaoLiberada() ? (
                      <Fluxo op="baixar" id={x.aut} botao="Registrar baixa">
                        <F l="CPF ou CNPJ no comprovante" n="favorecido" />
                        <F n="data_baixa" t="date" l="Liquidação" />
                        {x.doc ? (
                          <F
                            n="comprovante"
                            l="Comprovante da Central Fiscal"
                            o={provas.map(
                              (p) => [p.id, p.nome] as [string, string],
                            )}
                          />
                        ) : (
                          <>
                            {anteriores.some((y) => y.alvo === x.aut) && (
                              <F
                                n="anexado"
                                l="Reutilizar prova desta autorização"
                                opcional
                                o={anteriores
                                  .filter((y) => y.alvo === x.aut)
                                  .map(
                                    (y) => [y.id, y.nome] as [string, string],
                                  )}
                              />
                            )}
                            <F
                              n="prova"
                              t="file"
                              opcional={anteriores.some(
                                (y) => y.alvo === x.aut,
                              )}
                              l="Comprovante bancário"
                            />
                          </>
                        )}
                        <F
                          n="confirmo"
                          l="Liquidação conferida no banco"
                          o={[["sim", "Confirmada"]]}
                        />
                        <Fator />
                      </Fluxo>
                    ) : (
                      <p>{x.estado}</p>
                    )}
                  </>
                ) : (
                  op && (
                    <Fluxo op="solicitar" botao="Solicitar autorização">
                      <input type="hidden" name="parcela" value={x.parcela} />
                      <input type="hidden" name="destino" value={d.id} />
                      <F
                        n="conta"
                        l="Conta de saída"
                        o={contas
                          .filter((c) => c.entidade_id === x.entidade_id)
                          .map((c) => [c.id, c.nome] as [string, string])}
                      />
                      <F n="valor" l="Principal" t="number" v={x.saldo} />
                      {["juros", "multa", "desconto"].map((n) => (
                        <F key={n} n={n} l={n} t="number" v="0" />
                      ))}
                      <F
                        n="forma"
                        l="Meio"
                        o={[
                          ["pix", "Pix"],
                          ["transferencia", "TED"],
                          ...(x.origem_tipo === "reembolso"
                            ? []
                            : [["boleto", "Boleto"] as [string, string]]),
                        ]}
                      />
                      <F n="justificativa" l="Justificativa" />
                    </Fluxo>
                  )
                )}
              </article>
            );
          })}</Acervo>
      </section>
      <section id="destinos" className="card">
        <h2>Titularidade bancária</h2>
        {op && (
          <details>
            <summary>Cadastrar ou substituir conta</summary>
            <p>
              A substituição cancela autorizações em aberto e exige outra pessoa
              para validar.
            </p>
            <Fluxo op="banco" botao="Encaminhar à revisão">
              <F
                n="entidade"
                l="Entidade"
                o={entidades.map(
                  (x) => [x.id, x.nome_curto] as [string, string],
                )}
              />
              <F
                n="parceiro"
                l="Parceiro"
                o={parceiros.map((x) => [x.id, x.nome] as [string, string])}
              />
              {["Banco", "Agencia", "Conta", "Titular", "Documento"].map(
                (n) => (
                  <F key={n} l={n} n={n.toLowerCase()} />
                ),
              )}
              <F
                n="tipo"
                l="Tipo de Pix"
                o={["cpf", "cnpj", "telefone", "email", "aleatoria", "sem_pix"]}
              />
              <F n="pix" l="Chave se aplicável" opcional />
              <F n="inicio" t="date" l="Início" v={hoje()} />
              <F n="fim" t="date" l="Fim" />
              <F n="prova" t="file" l="Evidência oficial" />
              <Fator />
            </Fluxo>
          </details>
        )}
        <Acervo lista nome="contas">{bancos.map((b) => (
          <details open={detalhes?.id === b.id} key={b.id}>
            <summary>
              {b.nome} · {b.mascara} · {b.estado}
            </summary>
            {detalhes?.id !== b.id ? (
              <Link prefetch={false} href={"?banco=" + b.id + "#destinos"}>
                Consultar dados com registro de acesso
              </Link>
            ) : (
              <>
                <p>
                  {info.titular} · {info.documento} · {info.banco} · Ag.{" "}
                  {info.agencia} · Conta {info.conta} · {info.pix} ·{" "}
                  {data(info.inicio)} a {data(info.fim)}
                </p>
                <a href={link(b.prova, u)}>Evidência</a>
                {b.estado === "pendente" && b.autor !== u.id && (
                  <Fluxo op="revisao" id={b.id} botao="Concluir revisão">
                    <F
                      n="canal"
                      l="Verificação"
                      o={["banco", "psp", "documento"]}
                    />
                    <F n="referencia" l="Protocolo e referência" />
                    <F
                      n="decisao"
                      l="Resultado"
                      o={[
                        ["sim", "Titular confirmado"],
                        ["nao", "Divergência"],
                      ]}
                    />
                    <Fator />
                  </Fluxo>
                )}
              </>
            )}
          </details>
        ))}
        </Acervo><Acervo lista nome="pendências">{correcoes.map((x) => (
          <article key={x.id}>
            <h3>Rascunho sem envio</h3>
            <p>{x.texto}</p>
            {op && <Fluxo op="ciencia" id={x.id} botao="Registrar ciência" />}
          </article>
        ))}</Acervo>
      </section>
    </main>
  );
}
