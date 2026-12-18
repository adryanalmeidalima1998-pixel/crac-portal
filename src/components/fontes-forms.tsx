"use client";
import { useActionState, useState } from "react";
import { fonteAction } from "@/server/actions/governanca";
export function FormFonte({
  acao,
  campos = {},
  children,
  rotulo,
}: {
  acao: string;
  campos?: Record<string, string>;
  children: React.ReactNode;
  rotulo: string;
}) {
  const [estado, act, pending] = useActionState(fonteAction, null);
  return (
    <form action={act} className="stack">
      <input type="hidden" name="acao" value={acao} />
      {Object.entries(campos).map(([k, v]) => (
        <input type="hidden" key={k} name={k} value={v} />
      ))}
      {estado?.erro && <p className="alert alert-error">{estado.erro}</p>}
      {estado?.ok && <p className="alert alert-success">{estado.ok}</p>}
      {children}
      <button className="btn" disabled={pending}>
        {pending ? "Salvando..." : rotulo}
      </button>
    </form>
  );
}
export function RateioFonte({
  origens,
  fontes,
  rubricas,
}: {
  origens: {
    id: string;
    origem: string;
    descricao: string;
    entidade_id: string;
    valor: string;
  }[];
  fontes: { id: string; nome: string; entidade_id: string; status: string }[];
  rubricas: { id: string; nome: string; fonte_id: string; centro: string }[];
}) {
  const [origem, setOrigem] = useState(""),
    [qs, setQs] = useState([""]);
  const o = origens.find((x) => x.origem + ":" + x.id === origem);
  return (
    <FormFonte acao="rateio" rotulo="Confirmar classificação">
      <label>
        Origem existente
        <select
          name="origem"
          required
          value={origem}
          onChange={(e) => {
            setOrigem(e.target.value);
            setQs([""]);
          }}
        >
          <option value="">Selecione</option>
          {origens.map((x) => (
            <option key={x.id} value={x.origem + ":" + x.id}>
              {x.origem} · {x.descricao} · R$ {x.valor}
            </option>
          ))}
        </select>
      </label>
      <p>
        Rateio deve somar o valor da operação: {o?.valor ?? "—"}. Não cria
        movimentação financeira.
      </p>
      <div className="form-row">
        <label>
          Programa da despesa
          <input name="programa" list="programas" />
        </label>
        <label>
          Tipo de gasto da origem
          <input name="gasto" list="gastos" />
        </label>
      </div>
      <input type="hidden" name="qtd" value={qs.length} />
      {qs.map((f, i) => (
        <div className="card" key={i}>
          <div className="form-row">
            <label>
              Fonte
              <select
                required
                name={"fonte_" + i}
                value={f}
                onChange={(e) =>
                  setQs((xs) =>
                    xs.map((x, j) => (i === j ? e.target.value : x)),
                  )
                }
              >
                <option value="">Selecione</option>
                {fontes
                  .filter(
                    (x) =>
                      x.status === "ativa" && x.entidade_id === o?.entidade_id,
                  )
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nome}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Rubrica
              <select name={"rubrica_" + i} key={f}>
                <option value="">
                  Caixa da fonte (somente entrada ou restituição)
                </option>
                {rubricas
                  .filter((r) => r.fonte_id === f)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nome} · {r.centro}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Tipo
              <select name={"tipo_" + i}>
                <option value="despesa">Despesa</option>
                <option value="liberacao">Liberação</option>
                <option value="rendimento">Rendimento</option>
                <option value="restituicao">Restituição</option>
              </select>
            </label>
            <label>
              Valor R$
              <input
                type="number"
                min="0.01"
                step="0.01"
                name={"valor_" + i}
                required
              />
            </label>
            <label>
              Evidência
              <input name={"evidencia_" + i} required />
            </label>
          </div>
        </div>
      ))}
      <div className="toolbar">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={qs.length >= 50}
          onClick={() => setQs((x) => [...x, ""])}
        >
          + Rateio
        </button>
        {qs.length > 1 && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setQs((x) => x.slice(0, -1))}
          >
            Remover última linha
          </button>
        )}
      </div>
    </FormFonte>
  );
}
