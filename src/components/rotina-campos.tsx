import type { ReactNode } from "react";
export type Opcao = { id: string | number; nome: string };
export function Escolha({
  nome,
  label,
  opcoes,
  opcional = false,
}: {
  nome: string;
  label: string;
  opcoes: Opcao[];
  opcional?: boolean;
}) {
  return (
    <label>
      {label}
      <select name={nome} required={!opcional} defaultValue="">
        <option value="">Selecionar</option>
        {opcoes.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Campo({
  nome,
  label,
  tipo = "text",
  opcional = false,
  valor,
  min,
  step,
}: {
  nome: string;
  label: string;
  tipo?: string;
  opcional?: boolean;
  valor?: string | number;
  min?: number;
  step?: string;
}) {
  return (
    <label>
      {label}
      <input
        name={nome}
        type={tipo}
        required={!opcional}
        defaultValue={valor}
        min={min}
        step={step}
      />
    </label>
  );
}
export function Tabela({
  colunas,
  linhas,
}: {
  colunas: string[];
  linhas: ReactNode[][];
}) {
  return (
    <div className="card table-wrap">
      <table>
        <thead>
          <tr>
            {colunas.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v ?? "–"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!linhas.length && <p>Nenhum registro.</p>}
    </div>
  );
}
