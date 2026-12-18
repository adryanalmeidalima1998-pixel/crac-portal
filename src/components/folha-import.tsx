"use client";
import { Acervo } from "@/components/acervo";
import { useState, useTransition } from "react";
import Link from "next/link";
import { lerBicho, resumoMes, totaisPlano, PARAMETROS_PADRAO, type Mes, type Plano } from "@/lib/folha/planilha";
import { abasParaGravar } from "@/lib/folha/arquivo";
import type { Aba } from "@/lib/folha/arquivo";
import { temErroTotal } from "@/lib/folha/planilha";
import { moeda } from "@/lib/format";
import { importarFolhaAction } from "@/server/actions/importar";

const NOMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export function FolhaImport({ arquivo, hash, meses, plano, bicho, abas, anoInicial, anos, onGenerico }: {
  arquivo: string; hash: string; meses: Mes[]; plano: Plano | null; bicho: ReturnType<typeof lerBicho>; abas: Aba[]; anoInicial?: number; anos: number[]; onGenerico: () => void;
}) {
  const [ano, setAno] = useState(anoInicial ?? 0);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState(false);
  const [pendente, start] = useTransition();
  const avisos = meses.flatMap((m) => m.avisos.map((a) => `${NOMES[m.mes - 1]}: ${a}`));
  const t = plano ? totaisPlano(plano.itens, PARAMETROS_PADRAO) : null;

  function gravar() {
    setErro("");
    start(async () => {
      const r = await importarFolhaAction({ arquivo, sha256: hash, ano, meses, plano: plano?.itens ?? null, bicho: bicho.length ? bicho : null, abas: abasParaGravar(abas) });
      if (r.ok) setFeito(true);
      else setErro(r.erro);
    });
  }

  if (feito)
    return (
      <div className="card stack" style={{ alignItems: "flex-start" }}>
        <p className="alert alert-success">Folha importada: {meses.length} mês(es){plano ? " e o estudo da temporada" : ""}.</p>
        <div className="toolbar">
          <Link className="btn" href={`/financeiro?temporada=${ano}`}>Ver o painel</Link>
          <Link className="btn btn-ghost" href={`/folha?temporada=${ano}`}>Abrir a folha</Link>
          {plano && <Link className="btn btn-ghost" href={`/planejamento?temporada=${ano}`}>Planejamento da temporada</Link>}
        </div>
      </div>
    );

  return (
    <div className="card stack">
      <div className="card-head">
        <h2>Planilha de folha e custos do clube</h2>
        <button className="btn btn-ghost btn-sm" onClick={onGenerico}>Importar como lançamentos</button>
      </div>
      <p className="small muted">
        Reconheci {meses.length} aba(s) mensal(is){plano ? ", a aba TEMPORADA" : ""}{bicho.length ? " e a premiação (BICHO)" : ""}.
        As {abas.length} abas também ficam guardadas inteiras para consulta (só Administrador e Financeiro veem, porque têm CPF e PIX).
        Se um mês já foi importado, ele é substituído pela versão nova.
      </p>
      {erro && <p className="alert alert-error" role="alert">{erro}</p>}
      <label style={{ maxWidth: 200 }}>Ano das abas
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))}><option value={0}>Escolha o ano da planilha</option>{anos.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      {meses.length > 0 && (
        <div className="table-wrap">
          <Acervo matriz><table>
            <thead><tr><th>Mês</th><th className="num">Pessoas</th><th className="num">Custo bruto</th><th className="num">Descontos</th><th className="num">Entradas</th><th className="num">Total que a planilha dava</th><th>Portal</th></tr></thead>
            <tbody>
              {meses.map((m) => {
                const r = resumoMes(m);
                return (
                  <tr key={m.aba}>
                    <td>{NOMES[m.mes - 1]}</td>
                    <td className="num">{r.pessoas}</td>
                    <td className="num">{moeda(r.custo)}</td>
                    <td className="num">{r.descontos ? moeda(r.descontos) : "-"}</td>
                    <td className="num">{r.entradas ? moeda(r.entradas) : "-"}</td>
                    <td className="num">{m.totalPlanilha !== null ? moeda(m.totalPlanilha) : "-"}</td>
                    <td>{temErroTotal(m.avisos) ? <span className="badge badge-atencao" title="A fórmula de total da planilha estava errada; o portal recalculou pelas linhas">Corrigido</span> : <span className="badge badge-ok">Confere</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></Acervo>
        </div>
      )}
      {t && (
        <p className="small">
          <b>Estudo da temporada:</b> {plano!.itens.length} funções. Custo mensal com encargos, conferido: {moeda(t.mensal.comEncargos)}.
        </p>
      )}
      {avisos.length > 0 && (
        <details open>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>O que o portal ajustou ao ler a planilha ({avisos.length})</summary>
          <p className="small muted">Os valores gravados são sempre os calculados pelo portal, linha a linha. Depois de importado, o mês passa a ser mantido aqui: dá para editar, lançar e fechar sem voltar à planilha.</p>
          <ul className="small">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </details>
      )}
      <div><button className="btn" disabled={pendente || !ano} onClick={gravar}>{pendente ? "Gravando..." : ano ? `Importar para ${ano}` : "Importar folha"}</button></div>
    </div>
  );
}
