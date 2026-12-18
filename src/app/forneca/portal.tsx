"use client";
import { useActionState, useState } from "react";
import { pedido } from "./actions";
import { aviso } from "@/lib/fornecedores";
import type { Retorno } from "@/server/fornecedores/portal";
export function Portal({ pf, contato }: { pf: boolean; contato: string }) {
  const [novo, set] = useState(true),
    [versao, reiniciar] = useState(0);
  return (
    <>
      <div className="toolbar">
        {["Pré-cadastro", "Acompanhar protocolo"].map((x, i) => (
          <button
            aria-pressed={novo === (i === 0)}
            className={novo === (i === 0) ? "btn" : "btn btn-ghost"}
            key={x}
            onClick={() => {
              set(i === 0);
              reiniciar((v) => v + 1);
            }}
          >
            {x}
          </button>
        ))}
      </div>
      <Conteudo key={versao} novo={novo} pf={pf} contato={contato} />
    </>
  );
}
function Conteudo({
  novo,
  pf,
  contato,
}: {
  novo: boolean;
  pf: boolean;
  contato: string;
}) {
  const [r, act, busy] = useActionState<Retorno, FormData>(pedido, {});
  const [copiado, copiar] = useState(false);
  const fields = [
    ["nome", "Razão social ou nome"],
    ["fantasia", "Nome fantasia (opcional)"],
    ["documento", pf ? "CNPJ ou CPF" : "CNPJ"],
    ["representante", "Representante"],
    ["email", "E-mail"],
    ["telefone", "Telefone com DDD"],
    ["endereco", "Endereço"],
    ["cidade", "Cidade e UF"],
    ["categorias", "Bens e serviços (ex. pão, farmácia, transporte)"],
    ["cobertura", "Regiões atendidas"],
    ["capacidade", "Capacidade e prazo de entrega"],
    ["condicoes", "Condições comerciais"],
    ["referencias", "Histórico e referências (opcional)"],
  ];
  return (
    <>
      {r.erro && (
        <p role="alert" className="alert alert-error">
          {r.erro}
        </p>
      )}
      {r.segredo && (
        <div className="card stack" role="status">
          <h2>{r.estado}</h2>
          <p>Código privado de acompanhamento</p>
          <code style={{ overflowWrap: "anywhere", userSelect: "all" }}>
            {r.segredo}
          </code>
          <button
            className="btn btn-ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(r.segredo!);
                copiar(true);
              } catch {
                copiar(false);
              }
            }}
          >
            {copiado ? "Código copiado" : "Copiar código"}
          </button>
          <p>{r.aviso}</p>
          {r.confirmado && (
            <form className="stack" action={act}>
              <input type="hidden" name="segredo" value={r.segredo} />
              <label>
                Documento privado · PDF, PNG ou JPEG de até 3 MB
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  name="arquivo"
                />
              </label>
              {!r.banco && (
                <label>
                  Dados bancários opcionais · titular, documento, banco, agência
                  e conta
                  <textarea maxLength={400} name="banco" />
                  <small>
                    Não informe senhas, cartões ou códigos. Alterações exigem
                    novo protocolo.
                  </small>
                </label>
              )}
              <button disabled={busy} className="btn" name="op" value="anexar">
                Enviar para conferência
              </button>
            </form>
          )}
        </div>
      )}
      {novo && !r.segredo ? (
        <form action={act} className="card stack">
          <h2>Dados do fornecedor</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(100%,280px),1fr))",
              gap: 14,
            }}
          >
            {fields.map(([k, v]) => (
              <label key={k}>
                {v}
                <input
                  name={k}
                  required={!v.includes("opcional")}
                  maxLength={600}
                  type={k === "email" ? "email" : "text"}
                />
              </label>
            ))}
          </div>
          <input name="site" hidden autoComplete="off" />
          <label className="toolbar">
            <input type="checkbox" name="whatsapp" />
            Autorizo contato pelo WhatsApp.
          </label>
          <p className="small">
            O CRAC usará os dados para verificar a representação, analisar
            propostas, habilitação e pagamentos. O acesso é restrito às equipes
            autorizadas. Dados bancários e documentos devem ser enviados somente
            pelo protocolo após confirmação do contato. Para dúvidas ou
            exercício de direitos, contate {contato}.
          </p>
          <label className="toolbar">
            <input required type="checkbox" name="aceite" />
            Li o aviso de privacidade ({aviso}).
          </label>
          <button disabled={busy} className="btn" name="op" value="novo">
            Gerar protocolo privado
          </button>
        </form>
      ) : (
        <form className="card stack" action={act}>
          <label>
            Código privado
            <input
              autoComplete="off"
              name="segredo"
              defaultValue={r.segredo}
              required
              maxLength={64}
            />
          </label>
          <button disabled={busy} className="btn" name="op" value="consultar">
            Consultar situação
          </button>
        </form>
      )}
    </>
  );
}
