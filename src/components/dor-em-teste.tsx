"use client";
import { useState } from "react";
import { TESTES } from "@/lib/saude/ligacao-clinica.mjs";

type Pendencia = { atleta: string; teste: string; data: string };
const dia = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Dor durante teste ou avaliação, para quem aplica o teste (preparação física).
 * O registro vai para o DM, que confirma a liberação clínica. Aqui aparece só a pendência, sem detalhe clínico.
 */
export function DorEmTeste({ atletas, pendencias, hoje, podeRegistrar }: { atletas: { id: number; nome: string }[]; pendencias: Pendencia[]; hoje: string; podeRegistrar: boolean }) {
  const vazio = { atleta_id: "", teste: TESTES[0], data: hoje, regiao: "", intensidade: "", interrompeu: false, observacao: "" };
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(vazio);
  const [lista, setLista] = useState(pendencias);
  const [msg, setMsg] = useState<{ erro?: string; ok?: string }>({});
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const a = atletas.find((x) => String(x.id) === f.atleta_id);
    if (!a) return setMsg({ erro: "Escolha o atleta." });
    setSalvando(true); setMsg({});
    try {
      const r = await fetch("/api/saude/ocorrencias-teste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, atleta: a.nome, atleta_id: a.id }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Não foi possível registrar.");
      setLista((l) => [{ atleta: a.nome, teste: f.teste, data: f.data }, ...l]);
      setF(vazio); setAberto(false); setMsg({ ok: "Registrado. O DM vai confirmar a liberação clínica." });
    } catch (err) { setMsg({ erro: (err as Error).message }); } finally { setSalvando(false); }
  }

  return (
    <div className="card stack">
      <div className="card-head"><h2>Dor durante testes</h2>{podeRegistrar && <button type="button" className="btn btn-sm" onClick={() => setAberto((v) => !v)}>{aberto ? "Fechar" : "Registrar dor em teste"}</button>}</div>
      {msg.erro && <p className="alert alert-error" role="alert">{msg.erro}</p>}
      {msg.ok && <p className="alert alert-success">{msg.ok}</p>}
      {!lista.length ? <p className="small muted">Nenhum atleta aguardando liberação clínica.</p> : (
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {lista.map((p, i) => <li key={i} className="alert alert-info" style={{ margin: 0 }}><strong>{p.atleta}</strong> · dor durante {p.teste} em {dia(p.data)}: aguardando a liberação clínica do DM antes de treino intenso.</li>)}
        </ul>
      )}
      {aberto && (
        <form onSubmit={salvar} className="grid grid-2" style={{ gap: ".75rem" }}>
          <label>Atleta<select required value={f.atleta_id} onChange={(e) => setF({ ...f, atleta_id: e.target.value })}><option value="">Escolha…</option>{atletas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>
          <label>Teste ou avaliação<select value={f.teste} onChange={(e) => setF({ ...f, teste: e.target.value })}>{TESTES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>Data<input type="date" required value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
          <label>Onde doeu (região e lado)<input required maxLength={120} placeholder="Ex.: Posterior da coxa direita" value={f.regiao} onChange={(e) => setF({ ...f, regiao: e.target.value })} /></label>
          <label>Intensidade (0 a 10)<input inputMode="decimal" value={f.intensidade} onChange={(e) => setF({ ...f, intensidade: e.target.value })} /></label>
          <label style={{ display: "flex", alignItems: "center", gap: ".5rem" }}><input type="checkbox" checked={f.interrompeu} onChange={(e) => setF({ ...f, interrompeu: e.target.checked })} /> Teste interrompido pela dor</label>
          <label style={{ gridColumn: "1 / -1" }}>Observação para o DM (só o DM vê)<textarea rows={2} maxLength={1000} value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></label>
          <div style={{ gridColumn: "1 / -1" }}><button className="btn btn-primary" disabled={salvando}>{salvando ? "Salvando…" : "Registrar"}</button></div>
        </form>
      )}
    </div>
  );
}
