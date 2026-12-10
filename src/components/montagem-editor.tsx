"use client";
/**
 * Editor da montagem do elenco: campinho com o custo de cada posição e tabela editável das vagas (titular, reserva,
 * terceiro e base). Os totais mudam enquanto se digita; "Salvar" grava o cenário inteiro no servidor.
 */
import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { arquivarMontagemAction, criarMontagemAction, salvarMontagemAction } from "@/server/actions/montagem";
import { custoVaga, ORDEM_BASE, PAPEIS, POSICOES, proximaVaga, resumir, type Papel, type Posicao, type Vaga } from "@/lib/futebol/montagem";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const mil = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : brl.format(v));
/** Aceita "15000", "15.000", "15.000,50" e "15000.5". */
const lerValor = (s: string) => {
  const t = s.replace(/[R$\s]/g, "");
  if (!t) return 0;
  const n = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : /^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, "")) : Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const fmtCampo = (v: number) => (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) : "");

type Linha = Omit<Vaga, "salario" | "moradia" | "comissao"> & { salario: string; moradia: string; comissao: string; k: number };
type Dados = { id: string; versao: number; nome: string; temporada: number; meses: number | null; observacao: string | null; vagas: Vaga[] };

let seq = 0;
const paraLinha = (v: Vaga): Linha => ({ ...v, salario: fmtCampo(v.salario), moradia: fmtCampo(v.moradia), comissao: fmtCampo(v.comissao), k: ++seq });
const paraVaga = (l: Linha): Vaga => ({ posicao: l.posicao, papel: l.papel, ordem: l.ordem, salario: lerValor(l.salario), moradia: lerValor(l.moradia), comissao: lerValor(l.comissao), observacao: l.observacao ?? null });

export function MontagemEditor({ dados, podeEditar, temporadas }: { dados: Dados; podeEditar: boolean; temporadas: number[] }) {
  const router = useRouter();
  const [nome, setNome] = useState(dados.nome);
  const [temporada, setTemporada] = useState(dados.temporada);
  const [meses, setMeses] = useState(dados.meses ? String(dados.meses) : "");
  const [obs, setObs] = useState(dados.observacao ?? "");
  const [linhas, setLinhas] = useState<Linha[]>(() => dados.vagas.map(paraLinha));
  const [foco, setFoco] = useState<Posicao | null>(null);
  const [sujo, setSujo] = useState(false);
  const [versao, setVersao] = useState(dados.versao);
  const [estado, salvar, salvando] = useActionState(async (p: Awaited<ReturnType<typeof salvarMontagemAction>>, f: FormData) => {
    const r = await salvarMontagemAction(p, f);
    if (r?.versao) { setVersao(r.versao); setSujo(false); router.refresh(); }
    return r;
  }, null);

  const vagas = useMemo(() => linhas.map(paraVaga), [linhas]);
  const invalida = vagas.some((v) => [v.salario, v.moradia, v.comissao].some((x) => !Number.isFinite(x) || x < 0));
  const res = useMemo(() => resumir(vagas.map((v) => ({ ...v, salario: v.salario || 0, moradia: v.moradia || 0, comissao: v.comissao || 0 }))), [vagas]);
  const nMeses = Number(meses) || 0;

  const mudar = (k: number, campo: keyof Linha, v: string) => { setLinhas((ls) => ls.map((l) => (l.k === k ? { ...l, [campo]: v } : l))); setSujo(true); };
  const acrescentar = (pos: Posicao) => {
    setLinhas((ls) => {
      const pv = proximaVaga(ls.map(paraVaga), pos);
      return [...ls, { posicao: pos, papel: pv.papel, ordem: pv.ordem, salario: "", moradia: "", comissao: "", observacao: null, k: ++seq }];
    });
    setSujo(true);
  };
  const acrescentarBase = (pos: Posicao) => { setLinhas((ls) => [...ls, { posicao: pos, papel: "base", ordem: ORDEM_BASE, salario: "", moradia: "", comissao: "", observacao: null, k: ++seq }]); setSujo(true); };
  const remover = (k: number) => {
    setLinhas((ls) => {
      const alvo = ls.find((l) => l.k === k)!;
      // Reordena as vagas que vinham depois na mesma posição (a reserva vira titular só se o titular sair).
      const resto = ls.filter((l) => l.k !== k);
      if (alvo.papel === "base") return resto;
      const daPos = resto.filter((l) => l.posicao === alvo.posicao && l.papel !== "base").sort((a, b) => a.ordem - b.ordem);
      return resto.map((l) => {
        const i = daPos.findIndex((x) => x.k === l.k);
        if (i < 0) return l;
        const ordem = i + 1;
        return { ...l, ordem, papel: (ordem === 1 ? "titular" : ordem === 3 ? "terceiro" : "reserva") as Papel };
      });
    });
    setSujo(true);
  };

  const payload = JSON.stringify({ nome, temporada, meses: meses || null, observacao: obs || null, vagas });

  return (
    <div className="montagem">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {estado?.ok && !sujo && <p className="alert alert-success" role="status">{estado.ok}</p>}

      <div className="grid grid-4" style={{ marginBottom: 14 }}>
        <div className="card kpi"><div className="kpi-label">Custo mensal do elenco</div><div className="kpi-value">{brl.format(res.total)}</div><div className="kpi-foot">{res.atletas} vaga(s) · titulares {brl.format(res.titulares)}</div></div>
        <div className="card kpi"><div className="kpi-label">Média por atleta</div><div className="kpi-value">{brl.format(res.media)}</div><div className="kpi-foot">{res.semValor ? `${res.semValor} vaga(s) ainda sem valor` : "todas as vagas com valor"}</div></div>
        <div className="card kpi"><div className="kpi-label">{nMeses ? `Projeção em ${nMeses} meses` : "Projeção da temporada"}</div><div className="kpi-value">{nMeses ? brl.format(res.total * nMeses) : "-"}</div><div className="kpi-foot">{nMeses ? "custo mensal × meses de contrato" : "informe os meses de contrato"}</div></div>
        <div className="card kpi"><div className="kpi-label">Atletas da base</div><div className="kpi-value">{brl.format(res.base.total)}</div><div className="kpi-foot">{res.base.atletas ? `${res.base.atletas} atleta(s), fora do total` : "nenhum previsto"}</div></div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Campinho · 4-2-3-1</h2><span className="card-note">Custo mensal por posição (titular + reservas). Toque para editar.</span></div>
        <div className="campinho" role="list">
          <svg className="campinho-linhas campinho-linhas-h" viewBox="0 0 105 68" preserveAspectRatio="none" aria-hidden>
            <rect x="0.5" y="0.5" width="104" height="67" rx="1" />
            <line x1="52.5" y1="0.5" x2="52.5" y2="67.5" />
            <circle cx="52.5" cy="34" r="9.15" />
            <rect x="0.5" y="13.85" width="16.5" height="40.3" /><rect x="88" y="13.85" width="16.5" height="40.3" />
            <rect x="0.5" y="24.85" width="5.5" height="18.3" /><rect x="99" y="24.85" width="5.5" height="18.3" />
          </svg>
          <svg className="campinho-linhas campinho-linhas-v" viewBox="0 0 68 105" preserveAspectRatio="none" aria-hidden>
            <rect x="0.5" y="0.5" width="67" height="104" rx="1" />
            <line x1="0.5" y1="52.5" x2="67.5" y2="52.5" />
            <circle cx="34" cy="52.5" r="9.15" />
            <rect x="13.85" y="0.5" width="40.3" height="16.5" /><rect x="13.85" y="88" width="40.3" height="16.5" />
            <rect x="24.85" y="0.5" width="18.3" height="5.5" /><rect x="24.85" y="99" width="18.3" height="5.5" />
          </svg>
          {POSICOES.map((p) => {
            const pp = res.porPosicao.find((x) => x.id === p.id)!;
            return (
              <button key={p.id} type="button" role="listitem" className={`campinho-posicao${foco === p.id ? " ativo" : ""}`}
                style={{ ["--x" as string]: `${p.x}%`, ["--y" as string]: `${p.y}%`, ["--mx" as string]: `${p.mx}%`, ["--my" as string]: `${p.my}%` }}
                onClick={() => { setFoco(p.id); document.getElementById(`pos-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>
                <span className="cp-nome">{p.nome}</span>
                <span className="cp-total">{brl.format(pp.total)}</span>
                <span className="cp-vagas">{pp.vagas.map((v) => `${PAPEIS[v.papel].slice(0, 3)}. ${mil(custoVaga(v))}`).join(" · ") || "sem vaga"}</span>
              </button>
            );
          })}
        </div>
        <div className="campinho-setores">
          {res.porSetor.map((s) => (
            <div key={s.setor}><span>{s.setor}</span><b>{brl.format(s.total)}</b><i style={{ width: `${Math.min(100, s.pct)}%` }} /><small>{s.pct.toLocaleString("pt-BR")}% · {s.atletas} atleta(s)</small></div>
          ))}
        </div>
      </div>

      <form action={salvar} className="card" style={{ marginBottom: 14 }}>
        <input type="hidden" name="id" value={dados.id} />
        <input type="hidden" name="versao" value={versao} />
        <input type="hidden" name="dados" value={payload} />
        <div className="card-head"><h2>Cenário</h2>{podeEditar && <span className="card-note">{sujo ? "Alterações não salvas" : "Tudo salvo"}</span>}</div>
        <div className="form-row">
          <label>Nome<input value={nome} onChange={(e) => { setNome(e.target.value); setSujo(true); }} disabled={!podeEditar} maxLength={100} required /></label>
          <label>Temporada<select value={temporada} onChange={(e) => { setTemporada(Number(e.target.value)); setSujo(true); }} disabled={!podeEditar}>
            {[...new Set([...temporadas, dados.temporada])].sort().map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
          <label>Meses de contrato<input inputMode="numeric" value={meses} onChange={(e) => { setMeses(e.target.value.replace(/\D/g, "").slice(0, 2)); setSujo(true); }} disabled={!podeEditar} placeholder="ex.: 6" /></label>
        </div>
        <label>Observação<textarea rows={2} value={obs} onChange={(e) => { setObs(e.target.value); setSujo(true); }} disabled={!podeEditar} maxLength={2000} placeholder="Premissas da estimativa (ex.: moradia ainda não incluída)" /></label>

        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table className="montagem-tabela">
            <thead><tr><th>Posição</th><th>Vaga</th><th className="num">Salário</th><th className="num">Moradia</th><th className="num">Comissão</th><th className="num">Total</th>{podeEditar && <th />}</tr></thead>
            {POSICOES.map((p) => {
              const ls = linhas.filter((l) => l.posicao === p.id).sort((a, b) => a.ordem - b.ordem);
              const temBase = ls.some((l) => l.papel === "base");
              const pp = res.porPosicao.find((x) => x.id === p.id)!;
              return (
                <tbody key={p.id} id={`pos-${p.id}`} className={foco === p.id ? "foco" : undefined}>
                  {ls.map((l, i) => {
                    const v = paraVaga(l);
                    const ruim = (x: number) => !Number.isFinite(x) || x < 0;
                    return (
                      <tr key={l.k} className={l.papel === "base" ? "linha-base" : undefined}>
                        <td>{i === 0 ? <b>{p.nome}</b> : null}</td>
                        <td>{PAPEIS[l.papel]}{l.papel !== "base" && custoVaga({ salario: v.salario || 0, moradia: v.moradia || 0, comissao: v.comissao || 0 }) === 0 && <span className="badge badge-atencao" style={{ marginLeft: 6 }}>sem valor</span>}</td>
                        {(["salario", "moradia", "comissao"] as const).map((c) => (
                          <td key={c} className="num">
                            {podeEditar
                              ? <input className={`valor${ruim(v[c]) ? " invalido" : ""}`} inputMode="decimal" value={l[c]} aria-label={`${p.nome} ${PAPEIS[l.papel]} ${c}`} placeholder="0"
                                  onChange={(e) => mudar(l.k, c, e.target.value)} onBlur={(e) => { const n = lerValor(e.target.value); if (Number.isFinite(n)) mudar(l.k, c, fmtCampo(n)); }} />
                              : brl2.format(v[c] || 0)}
                          </td>
                        ))}
                        <td className="num"><b>{brl2.format(custoVaga({ salario: v.salario || 0, moradia: v.moradia || 0, comissao: v.comissao || 0 }))}</b></td>
                        {podeEditar && <td>{(l.papel !== "titular") && <button type="button" className="btn btn-ghost btn-sm" onClick={() => remover(l.k)} aria-label={`Remover ${PAPEIS[l.papel]} de ${p.nome}`}>Remover</button>}</td>}
                      </tr>
                    );
                  })}
                  <tr className="linha-subtotal">
                    <td colSpan={2}>
                      {podeEditar && <span className="toolbar" style={{ gap: 6 }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => acrescentar(p.id)}>+ vaga</button>
                        {!temBase && <button type="button" className="btn btn-ghost btn-sm" onClick={() => acrescentarBase(p.id)}>+ base</button>}
                      </span>}
                    </td>
                    <td colSpan={3} className="num small muted">Subtotal {p.nome.toLowerCase()} (sem base)</td>
                    <td className="num"><b>{brl2.format(pp.total)}</b></td>{podeEditar && <td />}
                  </tr>
                </tbody>
              );
            })}
            <tfoot>
              <tr><td colSpan={2}><b>Total do elenco</b></td><td className="num">{brl2.format(res.salario)}</td><td className="num">{brl2.format(res.moradia)}</td><td className="num">{brl2.format(res.comissao)}</td><td className="num"><b>{brl2.format(res.total)}</b></td>{podeEditar && <td />}</tr>
              {res.base.atletas > 0 && <tr><td colSpan={5} className="muted">Atletas da base (à parte)</td><td className="num">{brl2.format(res.base.total)}</td>{podeEditar && <td />}</tr>}
            </tfoot>
          </table>
        </div>
        {podeEditar && (
          <div className="toolbar montagem-salvar">
            <button className="btn" disabled={salvando || !sujo || invalida}>{salvando ? "Salvando..." : "Salvar cenário"}</button>
            {invalida && <span className="small" style={{ color: "var(--neg, #b42318)" }}>Há valor inválido em alguma vaga.</span>}
            {sujo && <span className="small muted">Gere o PDF depois de salvar, para ele sair com os valores novos.</span>}
          </div>
        )}
      </form>
    </div>
  );
}

/** Novo cenário: em branco ou cópia de um existente. */
export function NovaMontagem({ cenarios, temporadaPadrao, temporadas }: { cenarios: { id: string; nome: string }[]; temporadaPadrao: number; temporadas: number[] }) {
  const [estado, act, pendente] = useActionState(criarMontagemAction, null);
  const [chave] = useState(() => crypto.randomUUID());
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="form-row">
        <label>Nome<input name="nome" required maxLength={100} placeholder="ex.: Cenário enxuto Série D" /></label>
        <label>Temporada<select name="temporada" defaultValue={temporadaPadrao}>{temporadas.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      <label>Partir de<select name="copiar_de" defaultValue={cenarios[0]?.id ?? ""}><option value="">Em branco (só os titulares, sem valor)</option>{cenarios.map((c) => <option key={c.id} value={c.id}>Cópia de: {c.nome}</option>)}</select></label>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "..." : "Criar cenário"}</button></div>
    </form>
  );
}

export function ArquivarMontagem({ id, arquivado }: { id: string; arquivado: boolean }) {
  const [estado, act, pendente] = useActionState(arquivarMontagemAction, null);
  return (
    <form action={act} className="toolbar">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="arquivar" value={arquivado ? "0" : "1"} />
      <button className="btn btn-ghost" disabled={pendente}>{arquivado ? "Reabrir cenário" : "Arquivar cenário"}</button>
      {estado?.erro && <span className="small" style={{ color: "#b42318" }}>{estado.erro}</span>}
    </form>
  );
}
