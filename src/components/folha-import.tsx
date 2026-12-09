"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { lerBicho, lerMes, lerTemporada, resumoMes, totaisPlano, PARAMETROS_PADRAO, type Mes, type Plano } from "@/lib/folha/planilha";
import { temErroTotal } from "@/lib/folha/planilha";
import { moeda } from "@/lib/format";
import { importarFolhaAction } from "@/server/actions/importar";

export type Aba = { nome: string; linhas: unknown[][] };
const NOMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Detecta a planilha de folha do clube: abas com o nome do mês e blocos de elenco/prestadores. */
export function detectarFolha(abas: Aba[]) {
  const meses = abas.map((a) => lerMes(a.nome, a.linhas)).filter((m): m is Mes => !!m && m.itens.length > 0);
  const temporada = abas.find((a) => a.nome.trim().toUpperCase() === "TEMPORADA");
  const plano = temporada ? lerTemporada(temporada.linhas) : null;
  const bichoAba = abas.find((a) => a.nome.trim().toUpperCase() === "BICHO");
  const bicho = bichoAba ? lerBicho(bichoAba.linhas) : [];
  return meses.length || plano ? { meses, plano, bicho } : null;
}

/** Valores das células prontos para gravar (datas viram AAAA-MM-DD; linhas vazias no fim saem). */
function abasParaGravar(abas: Aba[]) {
  return abas.map((a) => {
    const linhas = a.linhas.slice(0, 3000).map((r) =>
      r.slice(0, 80).map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : typeof c === "string" ? c.slice(0, 2000) : typeof c === "number" || typeof c === "boolean" ? c : null)),
    );
    while (linhas.length && linhas[linhas.length - 1].every((c) => c === null || c === "")) linhas.pop();
    return { nome: a.nome.trim().slice(0, 80), linhas };
  });
}

export function FolhaImport({ arquivo, hash, meses, plano, bicho, abas, onGenerico }: {
  arquivo: string; hash: string; meses: Mes[]; plano: Plano | null; bicho: ReturnType<typeof lerBicho>; abas: Aba[]; onGenerico: () => void;
}) {
  const [ano, setAno] = useState(new Date().getFullYear());
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState(false);
  const [pendente, start] = useTransition();
  const anos = [ano - 1, ano, ano + 1].filter((v, i, a) => a.indexOf(v) === i).sort();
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
          <Link className="btn" href="/">Ver o painel</Link>
          <Link className="btn btn-ghost" href="/folha">Abrir a folha</Link>
          {plano && <Link className="btn btn-ghost" href="/planejamento">Planejamento da temporada</Link>}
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
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>{anos.map((a) => <option key={a}>{a}</option>)}</select>
      </label>
      {meses.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Mês</th><th className="num">Pessoas</th><th className="num">Custo bruto</th><th className="num">Descontos</th><th className="num">Entradas</th><th className="num">Total na planilha</th><th>Conferência</th></tr></thead>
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
                    <td>{temErroTotal(m.avisos) ? <span className="badge badge-alerta">Total com erro</span> : <span className="badge badge-ok">Confere</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {t && (
        <p className="small">
          <b>Estudo da temporada:</b> {plano!.itens.length} funções. Custo mensal com encargos, conferido: {moeda(t.mensal.comEncargos)}.
        </p>
      )}
      {avisos.length > 0 && (
        <details open>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>{avisos.length} ponto(s) de atenção na planilha</summary>
          <ul className="small">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </details>
      )}
      <div><button className="btn" disabled={pendente} onClick={gravar}>{pendente ? "Gravando..." : "Importar folha"}</button></div>
    </div>
  );
}
