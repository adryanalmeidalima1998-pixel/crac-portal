"use client";
/** Formulários da Fisiologia e dos materiais do DM. A regra fica no servidor; aqui só a coleta e a prévia do cálculo. */
import { useActionState, useMemo, useState, type ReactNode } from "react";
import { consumoAction, fisAction, importarGpsAction, importarPlanilhaAction } from "@/server/actions/fisiologia";
import { avaliar, leituraTiming, type Sexo } from "@/lib/fisiologia/maturacao";
import { PERIODOS, TIPOS_SESSAO } from "@/lib/fisiologia/regras";

type Op = { id: string; nome: string };
const novaChave = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);

export function FormFis({ campos, rotulo, children, inline, perigo, confirmar }: {
  campos: Record<string, string>; rotulo: string; children?: ReactNode; inline?: boolean; perigo?: boolean; confirmar?: string;
}) {
  const [estado, act, pendente] = useActionState(fisAction, null);
  return (
    <form action={act} className={inline ? "toolbar" : "stack"} data-acao={campos.acao}
      onSubmit={confirmar ? (e) => { if (!window.confirm(confirmar)) e.preventDefault(); } : undefined}>
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {Object.entries(campos).map(([n, v]) => <input key={n} type="hidden" name={n} value={v} />)}
      {children}
      <div className={inline ? undefined : "toolbar"}><button className={`btn btn-sm ${perigo ? "btn-danger" : ""}`} disabled={pendente}>{pendente ? "..." : rotulo}</button></div>
    </form>
  );
}

export function ImportarGpsForm({ equipes, hoje }: { equipes: Op[]; hoje: string }) {
  const [estado, act, pendente] = useActionState(importarGpsAction, null);
  return (
    <form action={act} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <label>Arquivo CSV do Catapult<input type="file" name="arquivo" accept=".csv,text/csv" required /></label>
      <div className="form-row">
        <label>Equipe<select name="equipe_id" required defaultValue={equipes[0]?.id}>{equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <label>Tipo<select name="tipo" defaultValue="Treino">{TIPOS_SESSAO.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Período<select name="periodo" defaultValue="Manhã">{PERIODOS.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Data (se o arquivo não trouxer)<input type="date" name="data" max={hoje} /></label>
      </div>
      <label>Título (opcional)<input name="titulo" maxLength={160} placeholder="Ex.: TREINO 09/12 (gerado da data se vazio)" /></label>
      <p className="small muted">Aceita o relatório do Catapult em inglês (Player Name, Period Number) e o modelo em português (Atleta, Distância Total...). O relatório de goleiros é reconhecido sozinho. Na próxima tela você confere os nomes antes de gravar.</p>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Lendo..." : "Ver prévia"}</button></div>
    </form>
  );
}

export function ImportarPlanilhaForm() {
  const [estado, act, pendente] = useActionState(importarPlanilhaAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <label>Planilha do formulário (CSV)<input type="file" name="arquivo" accept=".csv,text/csv" required /></label>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Lendo..." : "Ver prévia"}</button></div>
    </form>
  );
}

type LinhaPrevia = { nome: string; detalhe: string; atleta_id: number | null; como: string | null };
const COMO: Record<string, string> = { apelido: "vínculo salvo", nome: "mesmo nome", aproximado: "nome parecido, confira" };
/** Prévia da importação: cada nome do arquivo com o atleta sugerido, para trocar, escolher ou ignorar. */
export function PreviaForm({ id, acao, linhas, atletas, extra, rotulo }: {
  id: string; acao: "confirmar_gps" | "confirmar_planilha"; linhas: LinhaPrevia[]; atletas: { id: number; nome: string; equipe: string | null }[];
  extra?: ReactNode; rotulo: string;
}) {
  const [estado, act, pendente] = useActionState(fisAction, null);
  const [escolha, setEscolha] = useState<Record<number, string>>(() => Object.fromEntries(linhas.map((l, i) => [i, l.atleta_id ? String(l.atleta_id) : ""])));
  const faltam = linhas.filter((_, i) => !escolha[i]).length;
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="acao" value={acao} />
      <input type="hidden" name="id" value={id} />
      {extra}
      <div className="table-wrap"><table>
        <thead><tr><th>Nome no arquivo</th><th></th><th>Atleta do elenco</th></tr></thead>
        <tbody>{linhas.map((l, i) => (
          <tr key={l.nome} className={!escolha[i] ? "linha-alerta" : undefined}>
            <td><strong>{l.nome}</strong><div className="small muted">{l.detalhe}</div></td>
            <td className="small">{l.como ? <span className={`badge ${l.como === "aproximado" ? "badge-atencao" : "badge-ok"}`}>{COMO[l.como]}</span> : <span className="badge badge-alerta">sem correspondência</span>}</td>
            <td>
              <input type="hidden" name={`nome_${i}`} value={l.nome} />
              <select name={`atleta_${i}`} value={escolha[i]} onChange={(e) => setEscolha((x) => ({ ...x, [i]: e.target.value }))} aria-label={`Atleta para ${l.nome}`}>
                <option value="">Escolha...</option>
                <option value="ignorar">Ignorar este nome</option>
                {atletas.map((a) => <option key={a.id} value={a.id}>{a.nome}{a.equipe ? ` (${a.equipe})` : ""}</option>)}
              </select>
            </td>
          </tr>
        ))}</tbody>
      </table></div>
      <div className="toolbar">
        <button className="btn" disabled={pendente || faltam > 0}>{pendente ? "Gravando..." : rotulo}</button>
        {faltam > 0 && <span className="small muted">{faltam} nome(s) sem atleta: escolha ou marque para ignorar.</span>}
      </div>
    </form>
  );
}

const N = ({ nome, rotulo, max, passo = "1" }: { nome: string; rotulo: string; max: number; passo?: string }) => (
  <label>{rotulo}<input name={nome} type="number" min={0} max={max} step={passo} inputMode="decimal" /></label>
);
export function BemEstarForm({ atletas, data }: { atletas: { id: number; nome: string }[]; data: string }) {
  const [momento, setMomento] = useState<"pre" | "pos">("pre");
  return (
    <FormFis campos={{ acao: "bem_estar", momento }} rotulo="Registrar">
      <div className="toolbar">
        {([["pre", "Pré-treino (bem-estar)"], ["pos", "Pós-treino (PSE)"]] as const).map(([k, l]) => (
          <button key={k} type="button" className="chip" aria-current={momento === k ? "true" : undefined} onClick={() => setMomento(k)}>{l}</button>
        ))}
      </div>
      <div className="form-row">
        <label>Atleta<select name="atleta_id" required defaultValue=""><option value="" disabled>Escolha...</option>{atletas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>
        <label>Data<input type="date" name="data" defaultValue={data} required /></label>
        <label>Peso (kg)<input name="peso" type="number" min={30} max={200} step="0.1" inputMode="decimal" /></label>
      </div>
      {momento === "pre" ? (
        <>
          <div className="form-row">
            <N nome="sono" rotulo="Qualidade do sono (0 a 10)" max={10} />
            <N nome="horas_sono" rotulo="Horas dormidas" max={24} passo="0.5" />
            <N nome="recuperacao" rotulo="Recuperação (0 a 10)" max={10} />
            <label>Cor da urina (1 a 8)<input name="urina" type="number" min={1} max={8} step="1" inputMode="numeric" /></label>
          </div>
          <div className="form-row">
            <N nome="dor" rotulo="Dor (0 a 10)" max={10} />
            <label>Local da dor<input name="dor_local" maxLength={120} /></label>
            <label>Sintoma gastrointestinal<input name="gastro" maxLength={200} placeholder="Não, ou qual" /></label>
          </div>
        </>
      ) : (
        <div className="form-row">
          <N nome="pse" rotulo="PSE da sessão (0 a 10)" max={10} />
          <label>Duração (min)<input name="duracao_min" type="number" min={1} max={400} inputMode="numeric" placeholder="Vazio: usa o GPS do dia" /></label>
          <N nome="dor" rotulo="Dor (0 a 10)" max={10} />
          <label>Local da dor<input name="dor_local" maxLength={120} /></label>
        </div>
      )}
    </FormFis>
  );
}

export function MaturacaoForm({ atletas, hoje }: { atletas: { id: number; nome: string; nascimento: string | null; equipe: string | null }[]; hoje: string }) {
  const [v, setV] = useState({ atleta_id: "", data: hoje, sexo: "Masculino" as Sexo, estatura: "", peso: "", banco: "40", sentado_chao: "" });
  const [chave] = useState(novaChave);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const a = atletas.find((x) => String(x.id) === v.atleta_id);
  const r = useMemo(() => {
    if (!a?.nascimento || !v.estatura || !v.peso || !v.sentado_chao) return null;
    const x = avaliar({ sexo: v.sexo, nascimento: a.nascimento, data: v.data, estatura: Number(v.estatura), peso: Number(v.peso), banco: Number(v.banco || 0), sentadoChao: Number(v.sentado_chao) });
    return "erro" in x ? null : x;
  }, [a, v]);
  return (
    <FormFis campos={{ acao: "maturacao", chave_envio: chave, ...v }} rotulo="Salvar avaliação">
      <div className="form-row">
        <label>Atleta<select value={v.atleta_id} required onChange={(e) => set({ atleta_id: e.target.value })}><option value="" disabled>Escolha...</option>
          {atletas.map((x) => <option key={x.id} value={x.id} disabled={!x.nascimento}>{x.nome}{x.equipe ? ` (${x.equipe})` : ""}{x.nascimento ? "" : " (sem nascimento)"}</option>)}</select></label>
        <label>Data<input type="date" value={v.data} max={hoje} onChange={(e) => set({ data: e.target.value })} /></label>
        <label>Sexo<select value={v.sexo} onChange={(e) => set({ sexo: e.target.value as Sexo })}><option>Masculino</option><option>Feminino</option></select></label>
      </div>
      <div className="form-row">
        <label>Estatura (cm)<input value={v.estatura} inputMode="decimal" onChange={(e) => set({ estatura: e.target.value })} /></label>
        <label>Massa corporal (kg)<input value={v.peso} inputMode="decimal" onChange={(e) => set({ peso: e.target.value })} /></label>
        <label>Altura do banco (cm)<input value={v.banco} inputMode="decimal" onChange={(e) => set({ banco: e.target.value })} /></label>
        <label>Sentado: do chão até a cabeça (cm)<input value={v.sentado_chao} inputMode="decimal" onChange={(e) => set({ sentado_chao: e.target.value })} /></label>
      </div>
      {r && (
        <div className="card stack" style={{ background: "var(--fundo-suave, #f3f7fb)" }}>
          <div className="kpis">
            <div><span className="small muted">Idade</span><strong>{r.idade.toFixed(2)} anos</strong></div>
            <div><span className="small muted">Altura sentado / pernas</span><strong>{r.alturaSentado} / {r.comprimentoPernas} cm</strong></div>
            <div><span className="small muted">Distância do PVC</span><strong>{r.dpvc > 0 ? "+" : ""}{r.dpvc.toFixed(2)} anos</strong></div>
            <div><span className="small muted">Idade no PVC</span><strong>{r.idadePVC.toFixed(2)}</strong></div>
            <div><span className="small muted">Estado / timing</span><strong>{r.estado} · {r.timing}</strong></div>
          </div>
          <p className="small">{leituraTiming(r.timing)}</p>
          {[...r.avisos, ...r.alertas].map((t) => <p key={t} className="small alert alert-info">{t}</p>)}
        </div>
      )}
      <label>Observações<textarea name="observacoes" rows={2} maxLength={1000} /><span className="small" style={{ color: "var(--warning)" }}>Dor ou queixa não vai aqui: este campo é visível a toda a comissão. Registre no DM (Mapa de Dor e Ficha) ou em Fisiologia, Dor durante testes.</span></label>
    </FormFis>
  );
}

export function ConsumoForm({ locais, itens, casos, localPadrao, hoje }: {
  locais: Op[]; itens: { id: string; nome: string; unidade: string }[]; casos: { id: number; rotulo: string }[]; localPadrao: string | null; hoje: string;
}) {
  const [estado, act, pendente] = useActionState(consumoAction, null);
  const [chave] = useState(novaChave);
  const [f, setF] = useState({ data: hoje, local_id: localPadrao ?? locais[0]?.id ?? "", caso_id: "", observacao: "" });
  const [linhas, setLinhas] = useState([{ item_id: "", quantidade: "" }]);
  const dados = JSON.stringify({ ...f, itens: linhas.filter((l) => l.item_id && l.quantidade).map((l) => ({ item_id: l.item_id, quantidade: l.quantidade.replace(",", ".") })) });
  return (
    <form action={act} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="chave_envio" value={chave} />
      <input type="hidden" name="dados_json" value={dados} />
      <div className="form-row">
        <label>Data<input type="date" value={f.data} max={hoje} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
        <label>Local de estoque<select value={f.local_id} onChange={(e) => setF({ ...f, local_id: e.target.value })}>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label>Caso (opcional, fica só no DM)<select value={f.caso_id} onChange={(e) => setF({ ...f, caso_id: e.target.value })}><option value="">Sem caso</option>{casos.map((c) => <option key={c.id} value={c.id}>{c.rotulo}</option>)}</select></label>
      </div>
      {linhas.map((l, i) => (
        <div key={i} className="form-row">
          <label style={{ gridColumn: "span 2" }}>Item<select value={l.item_id} onChange={(e) => setLinhas((x) => x.map((y, j) => (j === i ? { ...y, item_id: e.target.value } : y)))}>
            <option value="">Escolha...</option>{itens.map((t) => <option key={t.id} value={t.id}>{t.nome} ({t.unidade})</option>)}</select></label>
          <label>Quantidade<input value={l.quantidade} inputMode="decimal" onChange={(e) => setLinhas((x) => x.map((y, j) => (j === i ? { ...y, quantidade: e.target.value } : y)))} /></label>
          <div className="toolbar" style={{ alignSelf: "end" }}><button type="button" className="btn btn-ghost btn-sm" disabled={linhas.length === 1} onClick={() => setLinhas((x) => x.filter((_, j) => j !== i))}>Remover</button></div>
        </div>
      ))}
      <div className="toolbar"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinhas((x) => [...x, { item_id: "", quantidade: "" }])}>Mais um item</button></div>
      <label>Observação interna do DM<input value={f.observacao} maxLength={500} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></label>
      <p className="small muted">O rascunho não mexe no estoque. A baixa acontece uma vez, quando você confirmar, e a movimentação registra só item, quantidade e "Departamento médico".</p>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar rascunho"}</button></div>
    </form>
  );
}
