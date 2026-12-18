"use client";
import { Acervo } from "@/components/acervo";
import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import Papa from "papaparse";
import readXlsxFile from "read-excel-file/universal";
import { FileSpreadsheet, Upload } from "lucide-react";
import {
  acharCabecalho, CAMPOS, converter, resumo, ROTULOS, sugerirMapeamento, type Campo, type Mapeamento,
} from "@/lib/finance/importacao";
import { data, moeda } from "@/lib/format";
import { importarAction } from "@/server/actions/importar";
import { FolhaImport } from "./folha-import";
import { detectarFolha } from "@/lib/folha/arquivo";

export type Aba = { nome: string; linhas: unknown[][] };
type Folha = ReturnType<typeof detectarFolha>;
const LETRA = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const celula = (v: unknown) => (v instanceof Date ? data(v.toISOString()) : v === null || v === undefined ? "" : String(v));

export async function lerArquivo(file: File): Promise<Aba[]> {
  const nome = file.name.toLowerCase();
  if (nome.endsWith(".csv") || nome.endsWith(".txt")) {
    const texto = await file.text();
    const r = Papa.parse<string[]>(texto, { skipEmptyLines: "greedy" });
    return [{ nome: "CSV", linhas: r.data }];
  }
  if (nome.endsWith(".xls")) throw new Error("Arquivo .xls antigo: abra no Excel e salve como .xlsx.");
  const abas = await readXlsxFile(file);
  return abas.map((a) => ({ nome: a.sheet, linhas: a.data as unknown[][] }));
}

async function sha256(file: File) {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function Importador({ anoInicial, anos }: { anoInicial?: number; anos: number[] }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [hash, setHash] = useState("");
  const [abas, setAbas] = useState<Aba[]>([]);
  const [abaIdx, setAbaIdx] = useState(0);
  const [cab, setCab] = useState(0);
  const [map, setMap] = useState<Mapeamento | null>(null);
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [erro, setErro] = useState("");
  const [arrastando, setArrastando] = useState(false);
  const [feito, setFeito] = useState<{ id: string; n: number } | null>(null);
  const [duplicada, setDuplicada] = useState(false);
  const [folha, setFolha] = useState<Folha>(null);
  const [pendente, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const aba = abas[abaIdx];
  const cabecalho = aba?.linhas[cab] ?? [];
  const nCols = Math.max(0, ...((aba?.linhas ?? []).slice(cab, cab + 50).map((r) => r.length)));
  const resultado = useMemo(() => (aba && map ? converter(aba.linhas, cab, map) : null), [aba, map, cab]);
  const res = resultado ? resumo(resultado.lancamentos) : null;

  function escolherAba(i: number, lista = abas) {
    setAbaIdx(i);
    const h = acharCabecalho(lista[i].linhas);
    setCab(h);
    setMap(sugerirMapeamento(lista[i].linhas[h] ?? []));
  }

  async function receber(file: File) {
    setErro("");
    setFeito(null);
    setDuplicada(false);
    if (file.size > 15 * 1024 * 1024) return setErro("Arquivo muito grande (máximo 15 MB).");
    try {
      const lidas = (await lerArquivo(file)).filter((a) => a.linhas.length > 1);
      if (!lidas.length) return setErro("Não encontrei dados nesse arquivo.");
      setArquivo(file);
      setHash(await sha256(file));
      setAbas(lidas);
      setFolha(detectarFolha(lidas));
      // Começa pela aba com mais linhas.
      const maior = lidas.reduce((m, a, i) => (a.linhas.length > lidas[m].linhas.length ? i : m), 0);
      escolherAba(maior, lidas);
      setEtapa(2);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui ler o arquivo.");
    }
  }

  function setColuna(campo: Campo, valor: string) {
    if (!map) return;
    const colunas = { ...map.colunas };
    if (valor === "") delete colunas[campo];
    else {
      const col = Number(valor);
      for (const k of Object.keys(colunas) as Campo[]) if (colunas[k] === col) delete colunas[k];
      colunas[campo] = col;
    }
    setMap({ ...map, colunas });
  }

  function gravar(forcar = false) {
    if (!arquivo || !map || !resultado) return;
    setErro("");
    start(async () => {
      const r = await importarAction({
        arquivo: arquivo.name,
        aba: aba.nome,
        sha256: hash,
        linhasLidas: Math.max(0, aba.linhas.length - cab - 1),
        ignoradas: resultado.ignoradas.length + resultado.erros.length,
        mapeamento: { ...map, colunas: map.colunas as Record<Campo, number> },
        avisos: [...resultado.erros, ...resultado.ignoradas].slice(0, 2000),
        lancamentos: resultado.lancamentos,
        forcar,
      });
      if (r.ok) setFeito({ id: r.id, n: r.lancamentos });
      else {
        setErro(r.erro);
        setDuplicada(!!r.duplicada);
      }
    });
  }

  const temValor = map && (map.colunas.valor !== undefined || map.colunas.entrada !== undefined || map.colunas.saida !== undefined);
  const temData = map && ["data", "competencia", "vencimento", "pagamento"].some((c) => map.colunas[c as Campo] !== undefined);

  if (feito)
    return (
      <div className="card stack" style={{ alignItems: "flex-start" }}>
        <p className="alert alert-success">Planilha importada: {feito.n} lançamentos gravados.</p>
        <div className="toolbar">
          <Link className="btn" href="/financeiro">Ver o painel</Link>
          <Link className="btn btn-ghost" href={`/lancamentos?importacao=${feito.id}`}>Conferir lançamentos</Link>
          <button className="btn btn-ghost" onClick={() => { setFeito(null); setEtapa(1); setAbas([]); setArquivo(null); }}>Importar outra</button>
        </div>
      </div>
    );

  return (
    <div className="stack">
      <div className="steps">
        {["Arquivo", "Colunas", "Conferir e gravar"].map((s, i) => (
          <span key={s} className={`step ${etapa === i + 1 ? "on" : etapa > i + 1 ? "done" : ""}`}>{i + 1}. {s}</span>
        ))}
      </div>
      {erro && <p className="alert alert-error" role="alert">{erro}</p>}

      {etapa === 1 && (
        <div
          className={`dropzone ${arrastando ? "on" : ""}`}
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
          onDragLeave={() => setArrastando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastando(false); const f = e.dataTransfer.files[0]; if (f) receber(f); }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
        >
          <Upload size={28} aria-hidden />
          <strong>Arraste a planilha aqui ou clique para escolher</strong>
          <span className="small muted">Excel (.xlsx) ou CSV. Extrato, contas a pagar, contas a receber, livro caixa ou orçamento realizado.</span>
          <input ref={input} type="file" accept=".xlsx,.csv,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) receber(f); e.target.value = ""; }} />
        </div>
      )}

      {etapa >= 2 && folha && arquivo && (
        <FolhaImport anoInicial={anoInicial} anos={anos} arquivo={arquivo.name} hash={hash} meses={folha.meses} plano={folha.plano} bicho={folha.bicho} abas={abas} onGenerico={() => setFolha(null)} />
      )}

      {etapa >= 2 && !folha && aba && map && (
        <div className="card stack">
          <div className="card-head">
            <h2><FileSpreadsheet size={14} aria-hidden /> {arquivo?.name}</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => { setEtapa(1); setAbas([]); }}>Trocar arquivo</button>
          </div>
          <div className="form-row">
            {abas.length > 1 && (
              <label>Aba
                <select value={abaIdx} onChange={(e) => escolherAba(Number(e.target.value))}>
                  {abas.map((a, i) => <option key={a.nome + i} value={i}>{a.nome} ({a.linhas.length} linhas)</option>)}
                </select>
              </label>
            )}
            <label>Linha do cabeçalho
              <select value={cab} onChange={(e) => { const h = Number(e.target.value); setCab(h); setMap(sugerirMapeamento(aba.linhas[h] ?? [])); }}>
                {aba.linhas.slice(0, 25).map((r, i) => (
                  <option key={i} value={i}>Linha {i + 1}: {r.filter((c) => c !== null && c !== "").slice(0, 4).map(celula).join(" | ").slice(0, 70)}</option>
                ))}
              </select>
            </label>
            <label>Quando a linha não diz o tipo
              <select value={map.tipoPadrao} onChange={(e) => setMap({ ...map, tipoPadrao: e.target.value as Mapeamento["tipoPadrao"] })}>
                <option value="auto">Pelo sinal do valor (negativo = despesa)</option>
                <option value="despesa">Tudo é despesa (contas a pagar)</option>
                <option value="receita">Tudo é receita (contas a receber)</option>
              </select>
            </label>
            <label>Sem coluna de situação
              <select value={map.situacaoPadrao} onChange={(e) => setMap({ ...map, situacaoPadrao: e.target.value as Mapeamento["situacaoPadrao"] })}>
                <option value="realizado">Já foi pago/recebido (extrato, caixa)</option>
                <option value="previsto">Ainda em aberto (a pagar/receber)</option>
              </select>
            </label>
          </div>

          <h2 style={{ marginTop: 6 }}>De qual coluna vem cada informação</h2>
          <p className="small muted">Já preenchi pelo nome das colunas. Ajuste o que estiver errado. Valor pode vir numa coluna só (com sinal ou com coluna de tipo) ou em Entrada e Saída separadas.</p>
          <div className="map-grid">
            {CAMPOS.map((c) => (
              <label key={c}>{ROTULOS[c]}
                <select value={map.colunas[c] ?? ""} onChange={(e) => setColuna(c, e.target.value)}>
                  <option value="">(não usar)</option>
                  {Array.from({ length: nCols }, (_, i) => (
                    <option key={i} value={i}>{LETRA(i)}: {celula(cabecalho[i]).slice(0, 40) || "(sem título)"}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {(!temValor || !temData) && <p className="alert alert-info">Escolha pelo menos uma coluna de valor e uma de data.</p>}
          {etapa === 2 && <div><button className="btn" disabled={!temValor || !temData} onClick={() => setEtapa(3)}>Conferir</button></div>}
        </div>
      )}

      {etapa === 3 && !folha && resultado && res && (
        <div className="card stack">
          <div className="grid grid-4">
            <div><div className="kpi-label">Lançamentos</div><div className="kpi-value">{res.total}</div><div className="small muted">{res.realizados} pagos/recebidos, {res.previstos} em aberto</div></div>
            <div><div className="kpi-label">Receitas</div><div className="kpi-value pos">{moeda(res.receitas)}</div></div>
            <div><div className="kpi-label">Despesas</div><div className="kpi-value neg">{moeda(res.despesas)}</div></div>
            <div><div className="kpi-label">Período</div><div className="kpi-value" style={{ fontSize: "1.1rem" }}>{data(res.de)} a {data(res.ate)}</div></div>
          </div>
          {resultado.erros.length > 0 && (
            <details open>
              <summary className="neg" style={{ cursor: "pointer", fontWeight: 700 }}>{resultado.erros.length} linha(s) com problema não serão importadas</summary>
              <ul className="small">{resultado.erros.slice(0, 50).map((e) => <li key={e.linha}>Linha {e.linha}: {e.motivo}</li>)}</ul>
            </details>
          )}
          {resultado.ignoradas.length > 0 && (
            <details>
              <summary className="muted" style={{ cursor: "pointer" }}>{resultado.ignoradas.length} linha(s) ignoradas (totais, saldos ou sem valor)</summary>
              <ul className="small">{resultado.ignoradas.slice(0, 50).map((e) => <li key={e.linha}>Linha {e.linha}: {e.motivo}</li>)}</ul>
            </details>
          )}
          <div className="table-wrap preview">
            <Acervo matriz><table>
              <thead><tr><th>Linha</th><th>Tipo</th><th>Competência</th><th>Vencimento</th><th>Pago em</th><th>Descrição</th><th>Categoria</th><th>Centro</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {resultado.lancamentos.slice(0, 30).map((l) => (
                  <tr key={l.linha}>
                    <td className="muted">{l.linha}</td>
                    <td><span className={`badge ${l.tipo === "receita" ? "badge-ok" : "badge-alerta"}`}>{l.tipo}</span></td>
                    <td>{data(l.competencia)}</td><td>{data(l.vencimento)}</td><td>{data(l.pagamento) || <span className="badge badge-atencao">em aberto</span>}</td>
                    <td className="ellipsis">{l.descricao}</td><td>{l.categoria ?? "-"}</td><td>{l.centro_custo ?? "-"}</td>
                    <td className="num">{moeda(l.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table></Acervo>
            {resultado.lancamentos.length > 30 && <p className="small muted">Mostrando 30 de {resultado.lancamentos.length}.</p>}
          </div>
          <div className="toolbar">
            <button className="btn btn-ghost" onClick={() => setEtapa(2)}>Voltar às colunas</button>
            {duplicada ? (
              <button className="btn btn-danger" disabled={pendente} onClick={() => gravar(true)}>Importar mesmo assim</button>
            ) : (
              <button className="btn" disabled={pendente || !resultado.lancamentos.length} onClick={() => gravar(false)}>
                {pendente ? "Gravando..." : `Gravar ${resultado.lancamentos.length} lançamentos`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
