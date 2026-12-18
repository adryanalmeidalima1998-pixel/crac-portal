"use client";
import { Acervo } from "@/components/acervo";
import { useState, useTransition } from "react";
import { lerArquivo, type Aba } from "./importador";
import { confirmarImportacaoAction, previaAction, type Previa } from "@/server/actions/comercial";
import { CAMPOS_CRM, ETAPAS, ROTULO_ALTERACAO, acharCabecalhoCrm, sugerirMapaCrm, type CampoCrm, type Etapa, type MapaCrm } from "@/lib/comercial/crm";

const LETRA = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const cel = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10).split("-").reverse().join("/") : v === null || v === undefined ? "" : String(v));
const ACAO: Record<string, { nome: string; badge: string }> = {
  criar: { nome: "Criar", badge: "badge-ok" }, atualizar: { nome: "Atualizar", badge: "badge-info" }, sem_alteracao: { nome: "Sem alteração", badge: "badge-muted" },
  repetida: { nome: "Repetida (consolidada)", badge: "badge-muted" }, rejeitar: { nome: "Rejeitada", badge: "badge-alerta" },
};
const fmt = (k: string, v: unknown) => (v === null || v === undefined || v === "" ? "vazio" : k === "valor" ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  : k === "etapa" ? ETAPAS[v as Etapa]?.nome ?? String(v) : k === "data_retorno" ? String(v).split("-").reverse().join("/") : String(v));

type Conf = { usar: boolean; linha_cabecalho: number; mapa: MapaCrm };

/** Planilha comercial: arquivo, abas, mapeamento, prévia (calculada no servidor a partir do próprio arquivo) e confirmação. */
export function ImportadorComercial({ chave, temporadaPadrao }: { chave: string; temporadaPadrao: number }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [abas, setAbas] = useState<Aba[]>([]);
  const [conf, setConf] = useState<Record<string, Conf>>({});
  const [temporada, setTemporada] = useState(String(temporadaPadrao));
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<string>("");
  const [pendente, inicia] = useTransition();

  const escolher = async (f: File | null) => {
    setErro(null); setPrevia(null); setArquivo(f); setAbas([]); setConf({});
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setErro("A planilha pode ter até 5 MB."); return; }
    try {
      const lidas = (await lerArquivo(f)).filter((a) => a.linhas.length > 0);
      if (!lidas.length) { setErro("A planilha está vazia."); return; }
      setAbas(lidas);
      const c: Record<string, Conf> = {};
      for (const a of lidas) {
        const h = acharCabecalhoCrm(a.linhas);
        const mapa = sugerirMapaCrm(a.linhas[h] ?? []);
        c[a.nome] = { usar: mapa.patrocinador !== undefined, linha_cabecalho: h, mapa };
      }
      setConf(c);
    } catch (e) { setErro((e as Error).message || "Não consegui ler o arquivo."); }
  };
  const muda = (aba: string, p: Partial<Conf>) => { setPrevia(null); setConf((c) => ({ ...c, [aba]: { ...c[aba], ...p } })); };
  const config = () => JSON.stringify({ temporada: Number(temporada), abas: abas.filter((a) => conf[a.nome]?.usar).map((a) => ({ nome: a.nome, linha_cabecalho: conf[a.nome].linha_cabecalho, mapa: conf[a.nome].mapa })) });
  const envio = () => { const fd = new FormData(); fd.set("arquivo", arquivo!); fd.set("config_json", config()); fd.set("chave", chave); return fd; };
  const verPrevia = () => inicia(async () => { setErro(null); const r = await previaAction(envio()); if (r.erro) setErro(r.erro); else setPrevia(r.previa!); });
  const confirmar = () => inicia(async () => { setErro(null); const r = await confirmarImportacaoAction(envio()); if (r?.erro) setErro(r.erro); });

  return (
    <div className="stack">
      {erro && <p className="alert alert-error" role="alert">{erro}</p>}
      <div className="card stack">
        <h2>1. Arquivo</h2>
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Planilha (.xlsx ou .csv, até 5 MB)<input type="file" accept=".xlsx,.csv" onChange={(e) => escolher(e.target.files?.[0] ?? null)} /></label>
          <label>Temporada padrão<input value={temporada} inputMode="numeric" onChange={(e) => { setTemporada(e.target.value); setPrevia(null); }} /></label>
          <div style={{ alignSelf: "end" }}><a className="btn btn-ghost btn-sm" href="/api/comercial/modelo">Baixar modelo</a></div>
        </div>
        <p className="small muted">A temporada da planilha (coluna "Temporada") vale quando existir; senão, esta. Uma oportunidade é única por patrocinador, cota e temporada.</p>
      </div>

      {abas.length > 0 && (
        <div className="card stack">
          <h2>2. Abas e colunas</h2>
          {abas.map((a) => {
            const c = conf[a.nome];
            const cab = a.linhas[c.linha_cabecalho] ?? [];
            const exemplo = a.linhas.slice(c.linha_cabecalho + 1, c.linha_cabecalho + 4);
            return (
              <fieldset key={a.nome} className="req-item">
                <legend>{a.nome} · {Math.max(0, a.linhas.length - c.linha_cabecalho - 1)} linha(s)</legend>
                <div className="toolbar">
                  <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" checked={c.usar} onChange={(e) => muda(a.nome, { usar: e.target.checked })} /> Importar esta aba</label>
                  <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Cabeçalho na linha
                    <select value={c.linha_cabecalho} onChange={(e) => { const h = Number(e.target.value); muda(a.nome, { linha_cabecalho: h, mapa: sugerirMapaCrm(a.linhas[h] ?? []) }); }}>
                      {a.linhas.slice(0, 15).map((_, i) => <option key={i} value={i}>{i + 1}</option>)}
                    </select>
                  </label>
                </div>
                {c.usar && (
                  <>
                    <div className="form-row">
                      {(Object.keys(CAMPOS_CRM) as CampoCrm[]).map((k) => (
                        <label key={k}>{CAMPOS_CRM[k].rotulo}{CAMPOS_CRM[k].obrigatorio ? " *" : ""}
                          <select value={c.mapa[k] ?? ""} onChange={(e) => { const m = { ...c.mapa }; if (e.target.value === "") delete m[k]; else m[k] = Number(e.target.value); muda(a.nome, { mapa: m }); }}>
                            <option value="">Não importar</option>
                            {cab.map((h, i) => <option key={i} value={i}>{LETRA(i)} · {cel(h) || "(sem título)"}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                    <div className="table-wrap">
                      <Acervo matriz><table className="small">
                        <thead><tr>{cab.map((h, i) => <th key={i}>{LETRA(i)} · {cel(h)}</th>)}</tr></thead>
                        <tbody>{exemplo.map((r, i) => <tr key={i}>{cab.map((_, j) => <td key={j} className="ellipsis">{cel(r[j])}</td>)}</tr>)}</tbody>
                      </table></Acervo>
                    </div>
                  </>
                )}
              </fieldset>
            );
          })}
          <div className="toolbar"><button type="button" className="btn" disabled={pendente || !Object.values(conf).some((c) => c.usar)} onClick={verPrevia}>{pendente && !previa ? "Calculando..." : "3. Ver prévia"}</button></div>
        </div>
      )}

      {previa && (
        <div className="card stack">
          <h2>Prévia: nada foi gravado ainda</h2>
          {previa.lote_anterior && <p className="alert alert-info">Este mesmo arquivo já foi importado no lote {previa.lote_anterior.numero} ({previa.lote_anterior.quando}). Reimportar não duplica: só aplica o que mudou.</p>}
          <div className="toolbar">
            {(["criar", "atualizar", "sem_alteracao", "repetida", "rejeitar"] as const).map((k) => (
              <button key={k} type="button" className="chip" aria-current={filtro === k ? "true" : undefined} onClick={() => setFiltro(filtro === k ? "" : k)}>
                {ACAO[k].nome}: <strong>{previa.resumo[k]}</strong>
              </button>
            ))}
            <span className="small muted">{previa.resumo.parceiros_novos} patrocinador(es) novo(s) entram no cadastro de parceiros.</span>
          </div>
          <div className="table-wrap">
            <Acervo matriz><table>
              <thead><tr><th>Aba · linha</th><th>Resultado</th><th>Patrocinador</th><th>Cota</th><th>O que acontece</th></tr></thead>
              <tbody>
                {previa.linhas.filter((l) => !filtro || l.acao === filtro).map((l) => (
                  <tr key={`${l.aba}-${l.linha}`}>
                    <td className="small" style={{ whiteSpace: "nowrap" }}>{l.aba} · {l.linha}</td>
                    <td><span className={`badge ${ACAO[l.acao].badge}`}>{ACAO[l.acao].nome}</span></td>
                    <td className="ellipsis">{l.patrocinador ?? <span className="muted">(vazio)</span>}{l.parceiro && <div className="small muted">{l.parceiro.novo ? "novo no cadastro" : `cadastro: ${l.parceiro.nome}`}</div>}</td>
                    <td className="small">{l.cota ?? "-"}{l.temporada ? ` · ${l.temporada}` : ""}</td>
                    <td className="small">
                      {l.acao === "rejeitar" && <span className="neg">{l.motivos.join(" ")}</span>}
                      {l.acao === "criar" && "Nova oportunidade"}
                      {l.acao === "repetida" && `Mesma oportunidade de ${l.repetida_de}: os dados se somam lá (vale o último valor preenchido).`}
                      {l.acao === "sem_alteracao" && `${l.oportunidade}: já está igual.`}
                      {l.acao === "atualizar" && (
                        <>{l.oportunidade}: {Object.entries(l.alteracoes).map(([k, [a, b]]) => `${ROTULO_ALTERACAO[k as keyof typeof ROTULO_ALTERACAO] ?? k} ${fmt(k, a)} → ${fmt(k, b)}`).join("; ")}</>
                      )}
                      {l.contrapartidas_novas.length > 0 && <div>+ contrapartidas: {l.contrapartidas_novas.join(", ")}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></Acervo>
          </div>
          <div className="toolbar">
            <button type="button" className="btn" disabled={pendente} onClick={confirmar}>
              {pendente ? "Importando..." : `Confirmar: criar ${previa.resumo.criar}, atualizar ${previa.resumo.atualizar}`}
            </button>
            <span className="small muted">As rejeitadas ficam registradas no lote. O arquivo original é guardado.</span>
          </div>
        </div>
      )}
    </div>
  );
}
