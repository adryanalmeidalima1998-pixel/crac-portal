import { Acao, Arquivo } from "./dossie";
import { one, query } from "@/server/db";
import { urlPrivada } from "@/server/fiscal/arquivos";
import type { Usuario } from "@/server/auth";
import { moeda } from "@/lib/format";
import { textoDDL } from "@/lib/ddl";
import { permite } from "@/lib/permissoes";
export async function Origem({ id }: { id: string }) {
  const r = await one(
    `SELECT r.*,f.nome fonte,k.nome rubrica,
ARRAY(SELECT DISTINCT o.numero FROM cmp_requisicoes o JOIN cmp_requisicao_itens b ON b.requisicao_id=o.id JOIN cmp_requisicao_itens a ON a.requisicao_id=r.id AND (a.item_id=b.item_id OR lower(trim(a.descricao))=lower(trim(b.descricao))) WHERE o.entidade_id=r.entidade_id AND o.id<>r.id AND o.criado_em BETWEEN r.criado_em-interval '30 days' AND r.criado_em+interval '30 days' AND o.status NOT IN ('cancelada','recusada') LIMIT 8) similares
FROM cmp_requisicoes r LEFT JOIN fin_fontes f ON f.id=r.fonte_id LEFT JOIN fin_rubricas k ON k.id=r.rubrica_id WHERE r.id=$1`,
    [id],
  );
  if (!r) return null;
  const regras = await query(
    `SELECT DISTINCT ON(natureza) * FROM cmp_politicas WHERE entidade_id=$1 AND fonte_id IS NOT DISTINCT FROM $2 AND current_date BETWEEN inicio AND fim AND $3 BETWEEN minimo AND maximo ORDER BY natureza,criado_em DESC`,
    [r.entidade_id, r.fonte_id, r.valor_compra_estimado],
  );
  return (
    <div>
      <p>
        {[r.destino, r.vinculo, r.fonte, r.rubrica].filter(Boolean).join(" · ")}
      </p>
      {regras.map((x) => (
        <p key={x.id}>
          DDL · {x.natureza} · {textoDDL(x as any)}
        </p>
      ))}
      {!regras.length && (
        <a href="/compras/politicas">
          DDL pendente de definição para esta estimativa
        </a>
      )}
      {!!r.similares.length && (
        <p className="alert alert-info">
          Itens similares em até 30 dias · {r.similares.join(", ")}. Revise
          possível fracionamento antes da decisão.
        </p>
      )}
    </div>
  );
}
export async function Governanca({
  id,
  u,
  editar,
}: {
  id: string;
  u: Usuario;
  editar: boolean;
}) {
  const p = await one("SELECT * FROM cmp_pedidos WHERE id=$1", [id]);
  if (!p) return null;
  const qs = await query(
    `SELECT q.*,a.nome,a.documento,q.validade::text ate FROM cmp_cotacoes q JOIN parceiros a ON a.id=q.fornecedor_id WHERE q.pedido_id=$1 ORDER BY valor_total,q.id`,
    [id],
  );
  const linhas = await query(
    "SELECT * FROM cmp_pedido_itens WHERE pedido_id=$1 ORDER BY ordem",
    [id],
  );
  const acesso =
    permite(u.perfil, "cmp.pedidos", "ver_todas") ||
    u.id === p.regra?.tesoureiro;
  const arqs = acesso
    ? await query(
        "SELECT id,finalidade,nome,hash FROM fin_dossie WHERE pedido_id=$1",
        [id],
      )
    : [];
  const menor = Math.min(...qs.map((x) => Number(x.valor_total))),
    rapido = Math.min(...qs.map((x) => x.prazo_entrega_dias ?? Infinity));
  const max = Math.max(...qs.map((x) => Number(x.valor_total)), 1);
  const anexos = (uso: string) =>
    arqs
      .filter((a) => a.finalidade === uso)
      .map((a) => (
        <option key={a.id} value={a.id}>
          {a.nome}
        </option>
      ));
  return (
    <section className="card g56" id="propostas">
      <div className="card-head">
        <h2>Comparar propostas</h2>
        <span className="card-note">
          Versão {p.revisao} · {qs.length} de 3 propostas
        </span>
      </div>
      <p>
        Condição do pedido · <strong>{p.condicao_pagamento}</strong> ·{" "}
        <a href="/compras/politicas" target="_blank">
          Conferir DDL
        </a>
      </p>
      {!qs.length && (
        <p>
          Inclua os fornecedores em Ajustar pedido. Salve a minuta para anexar
          as evidências.
        </p>
      )}
      {qs.map((q) => {
        const uso = "cotacao:" + q.id,
          d = q.proposta;
        return (
          <article key={q.id}>
            <div className="comparar56">
              <div>
                <strong>{q.nome}</strong>{" "}
                {q.escolhida && (
                  <span className="badge badge-ok">Escolhida</span>
                )}
                <div className="small">
                  {q.documento} · {q.condicao_pagamento} · validade {q.ate}
                </div>
              </div>
              <div>
                <strong>{moeda(+q.valor_total)}</strong>
                <div className="barra56">
                  <span style={{ width: (100 * q.valor_total) / max + "%" }} />
                </div>
                {+q.valor_total === menor
                  ? "Menor custo"
                  : "+" + moeda(q.valor_total - menor)}
              </div>
              <div>
                {q.prazo_entrega_dias ?? "—"} dias{" "}
                {q.prazo_entrega_dias === rapido && (
                  <strong> · Melhor prazo</strong>
                )}
              </div>
            </div>
            <p>
              {d
                ? [d.data, d.canal, d.disponibilidade, d.regularidade].join(
                    " · ",
                  )
                : "Conferência pendente"}
            </p>
            {d && (
              <details>
                <summary>Composição e evidência</summary>
                <p>
                  {d.itens
                    .map(
                      (i: Record<string, string>) =>
                        i.equivalente +
                        " · " +
                        i.quantidade +
                        " × " +
                        moeda(+i.preco),
                    )
                    .join(" / ")}
                </p>
                <p>
                  Frete {moeda(d.frete)} · desconto {moeda(d.desconto)} ·{" "}
                  {d.tributos}
                </p>
                <p>
                  {d.link} · {d.ddl} · {d.comunicacao}
                </p>
              </details>
            )}
            {editar && (
              <details>
                <summary>Documentar cotação</summary>
                <Arquivo id={id} uso={uso} />
                <Acao op="proposta" id={q.id} botao="Validar proposta">
                  <div className="form-row">
                    <label>
                      Evidência
                      <select name="evidencia" required>
                        <option value="">Selecione o anexo</option>
                        {anexos(uso)}
                      </select>
                    </label>
                    <label>
                      Canal
                      <select name="canal">
                        {["pdf", "foto", "email", "link", "online"].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Data
                      <input type="date" name="data" required />
                    </label>
                    <label>
                      URL da consulta
                      <input type="url" name="link" />
                    </label>
                  </div>
                  {linhas.map((i) => (
                    <div className="form-row" key={i.id}>
                      <label>
                        Item equivalente
                        <input
                          name="equivalente"
                          defaultValue={i.descricao}
                          required
                        />
                      </label>
                      <label>
                        Quantidade · {i.unidade}
                        <input
                          name="quantidade"
                          readOnly
                          value={i.quantidade}
                        />
                      </label>
                      <label>
                        Preço unitário
                        <input
                          name="preco"
                          type="number"
                          step=".0001"
                          min="0"
                          required
                        />
                      </label>
                    </div>
                  ))}
                  <div className="form-row">
                    {["frete", "desconto"].map((x) => (
                      <label key={x}>
                        {x} (R$)
                        <input
                          name={x}
                          type="number"
                          required
                          min="0"
                          step=".01"
                          defaultValue="0"
                        />
                      </label>
                    ))}
                    <label>
                      Disponibilidade
                      <input name="disponibilidade" required />
                    </label>
                  </div>
                  <label>
                    Impostos e documentos informados
                    <input name="tributos" required />
                  </label>
                  <label>
                    Registro da comunicação prévia do DDL ao fornecedor
                    <input name="comunicacao" minLength={5} required />
                  </label>
                </Acao>
              </details>
            )}
          </article>
        );
      })}
      {p.cotacao_justificativa && (
        <p>
          <strong>Motivo da escolha</strong> · {p.cotacao_justificativa}
        </p>
      )}
      {p.excecao && (
        <p className="alert alert-info">
          Exceção · {p.excecao.tipo} · {p.excecao.motivo}. A autorização assina
          também a exceção.
        </p>
      )}
      {editar && (
        <details>
          <summary>Solicitar exceção ao mínimo de propostas</summary>
          <Arquivo id={id} uso="excecao" />
          <Acao op="excecao" id={id} botao="Registrar exceção">
            <label>
              Motivo
              <select name="tipo">
                <option value="exclusivo">Fornecedor exclusivo</option>
                <option value="urgencia">Urgência comprovada</option>
                <option value="tecnica">Inviabilidade técnica</option>
              </select>
            </label>
            <label>
              Prova
              <select name="arquivo" required>
                {anexos("excecao")}
              </select>
            </label>
            <label>
              Justificativa escrita
              <textarea name="motivo" required minLength={8} />
            </label>
          </Acao>
        </details>
      )}
      {arqs.map((a) => (
        <p className="small" key={a.id}>
          <a href={urlPrivada(a.id, u.id)}>{a.nome}</a> · SHA-256{" "}
          {a.hash.slice(0, 16)}…
        </p>
      ))}
      {p.ciencia && <p>Ciência · {p.ciencia}</p>}
      {permite(u.perfil, "cmp.pedidos", "incluir") && (
        <>
          {p.status === "enviado" && !p.ciencia && (
            <Acao op="ciencia" id={id} botao="Confirmar ciência">
              <label>
                Confirmação do fornecedor, data e referência
                <input name="motivo" required minLength={8} />
              </label>
            </Acao>
          )}
          {["aguardando_aprovacao", "aprovado", "enviado"].includes(p.status) &&
            p.status_recebimento === "pendente" && (
              <details>
                <summary>Alterar preço ou condição</summary>
                <p>
                  A autorização atual perde efeito. Se já houve envio, documente
                  a suspensão com o fornecedor.
                </p>
                <Acao op="reabrir" id={id} botao="Invalidar decisão e reabrir">
                  <label>
                    Motivo
                    <input name="motivo" minLength={8} required />
                  </label>
                </Acao>
              </details>
            )}
        </>
      )}
    </section>
  );
}
