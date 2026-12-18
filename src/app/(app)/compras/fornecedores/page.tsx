import { Acervo } from "@/components/acervo";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { equipe, gestor, painel } from "@/server/fornecedores/gestao";
import { hoje } from "@/server/fornecedores/regras";
import { entidadesDoUsuario } from "@/server/entidades";
import {
  estados,
  itens,
  etapas,
  contratos,
  resultados,
  aviso,
} from "@/lib/fornecedores";
import { PageHead } from "@/components/ui";
import { Form } from "@/components/fornecedor-form";
const rot = (o: Record<string, string>, k: string) => o[k] ?? k;
const campo = (k: string, l: string, t = "text", obrig = true) => (
  <label>
    {l}
    <input name={k} required={obrig} type={t} maxLength={1600} />
  </label>
);
const lista = (
  k: string,
  l: string,
  op: Record<string, string>,
  vazio?: string,
) => (
  <label>
    {l}
    <select name={k} required={!vazio}>
      <option value="">{vazio ?? "Selecione"}</option>
      {Object.entries(op).map(([a, b]) => (
        <option key={a} value={a}>
          {b}
        </option>
      ))}
    </select>
  </label>
);
const opcoes = (xs: { id: string; nome: string }[]) =>
  Object.fromEntries(xs.map((x) => [x.id, x.nome]));
const links = {
  receita:
    "https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/Cnpjreva_S.aspx",
  federal:
    "https://www.gov.br/pt-br/servicos/emitir-certidao-de-regularidade-fiscal",
  estadual: "https://goias.gov.br/economia/",
  municipal: "https://catalao.go.gov.br/",
  trabalhista: "https://cndt-certidao.tst.jus.br/",
  fgts: "https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf",
  sancoes: "https://portaldatransparencia.gov.br/sancoes/consulta",
  societario:
    "https://www.gov.br/pt-br/servicos/consultar-cadastro-nacional-de-pessoas-juridicas",
};
const campos = {
  representante: "Representação",
  endereco: "Endereço",
  categorias: "Categorias",
  cobertura: "Cobertura",
  referencias: "Referências",
  capacidade: "Capacidade",
  condicoes: "Condições",
};
const consultas = Object.fromEntries(
  Object.entries(itens).filter(([k]) => !["banco", "habilitacao"].includes(k)),
);
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const u = await exigirLogin();
  if (!equipe(u)) notFound();
  const { id } = await searchParams,
    d = await painel(u, id),
    a = d.detalhe,
    p = a?.p,
    gerir = gestor(u);
  if (id && !p) notFound();
  return (
    <>
      <PageHead titulo="Habilitação de fornecedores">
        <a className="btn btn-ghost" href="/forneca">
          Canal público
        </a>
      </PageHead>
      <div className="stack" style={{ overflowWrap: "anywhere" }}>
        {a && p ? (
          <>
            <a href="/compras/fornecedores">Voltar à fila</a>
            <section className="card stack">
              <h2>
                {p.nome} · {p.documento}
              </h2>
              <p>
                {p.fantasia} · {p.email} · {p.telefone} ·{" "}
                {p.perfil.whatsapp
                  ? "WhatsApp autorizado"
                  : "Sem autorização para WhatsApp"}{" "}
                · {p.cidade}
              </p>
              <div className="form-row">
                {Object.entries(campos).map(([k, l]) => (
                  <div key={k}>
                    <strong>{l}</strong>
                    <p style={{ overflowWrap: "anywhere" }}>
                      {p.perfil[k] || "—"}
                    </p>
                  </div>
                ))}
              </div>
              <p className="small">
                {p.aviso ?? aviso} ·{" "}
                {p.contato_em
                  ? "Contato confirmado · " + p.contato_ref
                  : "Aguardando confirmação independente do contato."}
              </p>
              {p.exato && (
                <p className="alert alert-info">
                  Documento já cadastrado em {p.existente}. A aprovação preserva
                  o parceiro, seus papéis e contatos.
                </p>
              )}
              {!p.contato_em && (
                <Form id={id} op="contato" botao="Confirmar contato verificado">
                  {campo(
                    "referencia",
                    "Canal, data e referência da confirmação com o representante",
                  )}
                </Form>
              )}
              {a.banco && gerir && (
                <details>
                  <summary>
                    Conferência bancária ·{" "}
                    {p.banco_em ? "validada" : "pendente"}
                  </summary>
                  <p>{a.banco}</p>
                  {!p.banco_em && (
                    <Form id={id} op="banco" botao="Validar titularidade">
                      {campo("titular", "Documento do titular sem pontuação")}
                      {campo("referencia", "Fonte de verificação")}
                      {campo("arquivo", "Comprovante original", "file")}
                      <label>
                        <input type="checkbox" required name="confirma" />
                        Conferi o titular e os dados por canal independente.
                      </label>
                    </Form>
                  )}
                </details>
              )}
              <details>
                <summary>Documentos privados ({a.arquivos.length})</summary>
                {a.arquivos.map((x) => (
                  <p key={x.id} style={{ overflowWrap: "anywhere" }}>
                    <a href={"/api/fornecedores/" + x.id}>
                      {x.dia} · SHA-256 {x.hash}
                    </a>
                  </p>
                ))}
              </details>
            </section>
            <div className="card stack">
              <h2>Conferência documental</h2>
              <p>
                Confira os itens exigidos pelo ato aplicável. Use o documento
                exato e a jurisdição competente. Os links locais são de Goiás e
                Catalão. Uma ocorrência por nome não comprova vínculo ou
                impedimento.
              </p>
              <div className="table-wrap">
                <Acervo><table>
                  <thead>
                    <tr>
                      <th>Verificação manual</th>
                      <th>Última consulta</th>
                      <th>Validade</th>
                      <th>Fonte</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(consultas).map(([k, l]) => {
                      const x = a.historico.find((r) => r.item === k),
                        url = rot(links, k);
                      return (
                        <tr key={k}>
                          <td>{l}</td>
                          <td>
                            {x
                              ? rot(resultados, x.resultado)
                              : "A conferir se exigido"}
                          </td>
                          <td>
                            {x?.ate && x.ate < hoje() ? "Vencido · " : ""}
                            {x?.ate ?? "—"}
                          </td>
                          <td>
                            {url.startsWith("https") ? (
                              <a href={url} target="_blank" rel="noreferrer">
                                Consultar órgão
                              </a>
                            ) : (
                              "Documento autorizado"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table></Acervo>
              </div>
              <details>
                <summary>Registrar consulta ou indisponibilidade</summary>
                <Form id={id} op="conferencia" botao="Salvar conferência">
                  <div className="form-row">
                    {lista("item", "Item", consultas)}
                    {lista("resultado", "Resultado", resultados)}
                    {campo("consulta", "Data real", "date")}
                    {campo("validade", "Validade ou revisão", "date", false)}
                  </div>
                  {campo("fonte", "Órgão ou fonte autorizada")}
                  {campo("referencia", "Protocolo ou referência")}
                  {lista(
                    "regra",
                    "Regra analisada para sanções",
                    Object.fromEntries(
                      d.regras
                        .filter(
                          (x) =>
                            x.entidade_id === p.entidade_id &&
                            x.requisitos.includes("sancoes"),
                        )
                        .map((x) => [
                          x.id,
                          "#" +
                            x.id +
                            " · " +
                            x.ato +
                            " · " +
                            rot(etapas, x.etapa),
                        ]),
                    ),
                    "Sem regra específica",
                  )}
                  {campo("escopo", "Escopo e conclusão da revisão humana")}
                  {lista(
                    "existente",
                    "Original já anexado",
                    opcoes(
                      a.arquivos.map((x) => ({
                        id: x.id,
                        nome: x.dia + " · " + x.hash.slice(0, 14),
                      })),
                    ),
                    "Nenhum",
                  )}
                  {campo(
                    "arquivo",
                    "Ou enviar original (PDF, PNG ou JPEG de até 3 MB)",
                    "file",
                    false,
                  )}
                </Form>
              </details>
              <details>
                <summary>Histórico de conferências</summary>
                {a.historico.map((x) => (
                  <p key={x.id}>
                    {x.dia} · {x.autor_nome} · {rot(itens, x.item)} ·{" "}
                    {rot(resultados, x.resultado)} · {x.escopo}{" "}
                    {x.regra_id && "· Regra " + x.regra_id} · {x.fonte} ·{" "}
                    {x.referencia}{" "}
                    {x.arquivo_id && (
                      <a href={"/api/fornecedores/" + x.arquivo_id}>Original</a>
                    )}
                  </p>
                ))}
              </details>
            </div>
            <div className="card stack">
              <h2>Decisão e regularização</h2>
              {a.decisoes.map((x) => (
                <p key={x.id}>
                  {x.dia} · {x.autor_nome} · {rot(estados, x.estado)} ·{" "}
                  {x.criterio} · {x.referencia} · {x.ate ?? "Sem vigência"}
                </p>
              ))}
              {gerir && (
                <Form op="decidir" id={id} botao="Registrar decisão">
                  <div className="form-row">
                    {lista(
                      "estado",
                      "Decisão",
                      Object.fromEntries(
                        Object.entries(estados).filter(
                          ([k]) => k !== "recebido",
                        ),
                      ),
                    )}
                    {campo(
                      "validade",
                      "Validade da habilitação",
                      "date",
                      false,
                    )}
                  </div>
                  {campo("criterio", "Critério e justificativa")}
                  {campo("referencia", "Referência documental")}
                  <input type="hidden" name="vinculo" value={p.exato ?? ""} />
                  <label>
                    <input name="conferido" type="checkbox" />
                    Conferi representação, duplicidades, documento e o vínculo
                    antes de habilitar.
                  </label>
                </Form>
              )}
              <details>
                <summary>Rascunho de regularização</summary>
                <Form op="rascunho" id={id} botao="Salvar sem enviar">
                  <textarea
                    name="texto"
                    required
                    defaultValue={
                      p.rascunho ??
                      "Solicitamos a regularização dos seguintes itens e o envio dos comprovantes pelo protocolo privado."
                    }
                  />
                </Form>
              </details>
            </div>
          </>
        ) : (
          <section className="card stack">
            <h2>Protocolos recebidos</h2>
            {!d.lista.length ? (
              <p>Aguardando pré-cadastros.</p>
            ) : (
              <div className="table-wrap">
                <Acervo><table>
                  <thead>
                    <tr>
                      <th>Recebido</th>
                      <th>Entidade</th>
                      <th>Fornecedor</th>
                      <th>Documento</th>
                      <th>Situação</th>
                      <th>Validade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.lista.map((x) => (
                      <tr key={x.id}>
                        <td>{x.dia}</td>
                        <td>{x.entidade}</td>
                        <td>
                          <a href={"?id=" + x.id}>{x.nome}</a>
                        </td>
                        <td>
                          {x.documento}
                          {x.duplicado && (
                            <p className="small">Conferir duplicidade</p>
                          )}
                        </td>
                        <td>
                          {x.estado === "habilitado" && x.ate < hoje()
                            ? "Expirado"
                            : rot(estados, x.estado)}
                        </td>
                        <td>{x.ate ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></Acervo>
              </div>
            )}
          </section>
        )}
        <section className="card stack">
          <h2>Matriz de exigências</h2>
          <p>
            As regras vigentes se somam. Cada regra exige habilitação vigente
            mais os itens selecionados. Sem regra aplicável, nenhuma restrição
            documental é presumida.
          </p>
          {d.regras.map((r) => (
            <p key={r.id}>
              #{r.id} · {r.entidade} · {r.fonte ?? "Todas as fontes"} ·{" "}
              {rot(contratos, r.contrato)} · {rot(etapas, r.etapa)} · {r.ini} a{" "}
              {r.ate} ·{" "}
              {r.requisitos.map((k: string) => rot(itens, k)).join(", ")} ·{" "}
              {r.ato}
            </p>
          ))}
          {gerir && (
            <details>
              <summary>Registrar regra aprovada</summary>
              <Form op="regra" botao="Aplicar regra">
                <div className="form-row">
                  {lista(
                    "entidade",
                    "Entidade",
                    opcoes(await entidadesDoUsuario(u)),
                  )}
                  {lista("fonte", "Fonte", opcoes(d.fontes), "Todas")}
                  {lista("contrato", "Contratação", contratos)}
                  {lista("etapa", "Etapa", etapas)}
                  {campo("inicio", "Início", "date")}
                  {campo("fim", "Fim", "date")}
                </div>
                <div className="form-row">
                  {Object.entries(itens).map(([k, v]) => (
                    <label key={k}>
                      <input type="checkbox" name="item" value={k} />
                      {v}
                    </label>
                  ))}
                </div>
                {campo("ato", "Ato de aprovação e referência")}
              </Form>
            </details>
          )}
        </section>
      </div>
    </>
  );
}
