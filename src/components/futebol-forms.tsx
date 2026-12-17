"use client";
/**
 * Formulários do Futebol. O editor de sessão é adaptado do microciclo do Guarani (MicrocicloEditor.js:
 * SessaoModal e BlocoForm): tipo campo/goleiros, valência em chips, blocos com categoria, momento do jogo,
 * espaço, grupo e descrição, e inclusão a partir da biblioteca. Sem a prancheta de desenho nesta etapa.
 */
import { useActionState, useMemo, useState, type ReactNode } from "react";
import { futebolAction, salvarExercicioAction, salvarJogoAction, salvarSessaoAction } from "@/server/actions/futebol";
import { CATEGORIAS, FASES, opcoesFoco } from "@/lib/futebol/microciclo";

type Op = { id: string; nome: string };
type Exercicio = { id: string; tipo: "campo" | "goleiros"; titulo: string; categoria: string | null; fase: string | null; minutos: number | null; espaco: string | null; descricao: string | null };
const novaChave = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);

export function FormAcao({ campos, rotulo, children, inline, perigo, chave, confirmar }: {
  campos: Record<string, string>; rotulo: string; children?: ReactNode; inline?: boolean; perigo?: boolean; chave?: boolean; confirmar?: string;
}) {
  const [estado, act, pendente] = useActionState(futebolAction, null);
  const [k] = useState(novaChave);
  return (
    <form action={act} className={inline ? "toolbar" : "stack"} data-acao={campos.acao}
      onSubmit={confirmar ? (e) => { if (!window.confirm(confirmar)) e.preventDefault(); } : undefined}>
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {Object.entries(campos).map(([n, v]) => <input key={n} type="hidden" name={n} value={v} />)}
      {chave && <input type="hidden" name="chave" value={k} />}
      {children}
      <div className={inline ? undefined : "toolbar"}><button className={`btn btn-sm ${perigo ? "btn-danger" : ""}`} disabled={pendente}>{pendente ? "..." : rotulo}</button></div>
    </form>
  );
}

type BlocoF = { exercicio_id: string | null; titulo: string; categoria: string; fase: string; minutos: string; espaco: string; grupo: string; descricao: string; realizado: string };
const vazio = (tipo: string): BlocoF => ({ exercicio_id: null, titulo: "", categoria: "", fase: "", minutos: "", espaco: "", grupo: tipo === "goleiros" ? "Goleiros" : "", descricao: "", realizado: "" });
export type InicialSessao = {
  id: string | null; equipe_id: string; data: string; horario: string | null; tipo: "campo" | "goleiros"; valencia: string | null; objetivo: string | null; local: string | null;
  status: string; responsavel: string | null; material: string | null; observacoes: string | null;
  blocos: { exercicio_id: string | null; titulo: string; categoria: string | null; fase: string | null; minutos: number | null; espaco: string | null; grupo: string | null; descricao: string | null; realizado: number | null }[];
};

export function SessaoForm({ inicial, equipes, biblioteca, chave }: { inicial: InicialSessao; equipes: Op[]; biblioteca: Exercicio[]; chave: string }) {
  const [estado, act, pendente] = useActionState(salvarSessaoAction, null);
  const [f, setF] = useState({ equipe_id: inicial.equipe_id, data: inicial.data, horario: inicial.horario ?? "", tipo: inicial.tipo, valencia: inicial.valencia ?? "",
    objetivo: inicial.objetivo ?? "", local: inicial.local ?? "", status: inicial.status, responsavel: inicial.responsavel ?? "", material: inicial.material ?? "", observacoes: inicial.observacoes ?? "" });
  const [blocos, setBlocos] = useState<BlocoF[]>(inicial.blocos.map((b) => ({ exercicio_id: b.exercicio_id, titulo: b.titulo, categoria: b.categoria ?? "", fase: b.fase ?? "",
    minutos: b.minutos != null ? String(b.minutos) : "", espaco: b.espaco ?? "", grupo: b.grupo ?? "", descricao: b.descricao ?? "", realizado: b.realizado != null ? String(b.realizado) : "" })));
  const [verBib, setVerBib] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const muda = (i: number, p: Partial<BlocoF>) => setBlocos((l) => l.map((b, j) => (j === i ? { ...b, ...p } : b)));
  const mover = (i: number, d: number) => setBlocos((l) => { const b = [...l]; const [x] = b.splice(i, 1); b.splice(i + d, 0, x); return b; });
  const focos = opcoesFoco(f.tipo);
  const total = blocos.reduce((a, b) => a + (Number(b.minutos) || 0), 0);
  const bib = useMemo(() => biblioteca.filter((x) => x.tipo === f.tipo), [biblioteca, f.tipo]);
  const dados = JSON.stringify({ ...f, blocos: blocos.filter((b) => b.titulo.trim()).map((b) => ({ ...b, minutos: b.minutos || null, realizado: b.realizado || null })) });
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      <input type="hidden" name="dados_json" value={dados} />
      <div className="card stack">
        <div className="toolbar">
          {([["campo", "Treino de campo"], ["goleiros", "Treino de goleiros"]] as const).map(([k, l]) => (
            <button key={k} type="button" className={`chip`} aria-current={f.tipo === k ? "true" : undefined} onClick={() => set({ tipo: k, valencia: "" })}>{l}</button>
          ))}
          <span className="small muted">{total} min previstos</span>
        </div>
        <div className="form-row">
          {equipes.length > 1 ? <label>Equipe<select value={f.equipe_id} onChange={(e) => set({ equipe_id: e.target.value })}>{equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label> : null}
          <label>Data<input type="date" value={f.data} required onChange={(e) => set({ data: e.target.value })} /></label>
          <label>Horário<input type="time" value={f.horario} onChange={(e) => set({ horario: e.target.value })} /></label>
          <label>Local<input value={f.local} maxLength={120} placeholder="CT, Estádio, campo 2" onChange={(e) => set({ local: e.target.value })} /></label>
          <label>Situação<select value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="planejada">Planejada</option><option value="realizada">Realizada</option><option value="cancelada">Cancelada</option></select></label>
        </div>
        <div>
          <span className="small" style={{ fontWeight: 700 }}>{f.tipo === "goleiros" ? "Foco do treino de goleiros" : "Valência principal"}</span>
          <div className="toolbar" style={{ marginTop: 6 }}>
            {Object.entries(focos).map(([k, x]) => (
              <button key={k} type="button" className="chip" title={x.desc} onClick={() => set({ valencia: f.valencia === k ? "" : k })}
                style={f.valencia === k ? { background: x.cor, color: x.texto, borderColor: x.cor } : undefined}>{x.label}</button>
            ))}
          </div>
          {f.valencia && focos[f.valencia] && <p className="small muted" style={{ marginTop: 4 }}>{focos[f.valencia].desc}</p>}
        </div>
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Objetivo da sessão<input value={f.objetivo} maxLength={500} placeholder="Ex.: pressão pós-perda e ataque ao corredor" onChange={(e) => set({ objetivo: e.target.value })} /></label>
          <label>Responsável<input value={f.responsavel} maxLength={120} onChange={(e) => set({ responsavel: e.target.value })} /></label>
          <label>Material<input value={f.material} maxLength={1000} placeholder="Cones, coletes, minigols" onChange={(e) => set({ material: e.target.value })} /></label>
        </div>
      </div>

      <div className="card stack">
        <div className="card-head"><h2>Exercícios</h2>
          <div className="toolbar">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setVerBib((v) => !v)}>Da biblioteca ({bib.length})</button>
            <button type="button" className="btn btn-sm" onClick={() => setBlocos((l) => [...l, vazio(f.tipo)])}>Novo exercício</button>
          </div>
        </div>
        {verBib && (
          <div className="table-wrap" style={{ maxHeight: 260, overflowY: "auto" }}>
            {bib.length ? <table><tbody>{bib.map((x) => (
              <tr key={x.id}><td><strong>{x.titulo}</strong> <span className="small muted">{[x.categoria, x.fase].filter(Boolean).join(" · ")}</span></td><td className="num small">{x.minutos ? `${x.minutos} min` : ""}</td>
                <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setBlocos((l) => [...l, { exercicio_id: x.id, titulo: x.titulo, categoria: x.categoria ?? "", fase: x.fase ?? "", minutos: x.minutos != null ? String(x.minutos) : "", espaco: x.espaco ?? "", grupo: f.tipo === "goleiros" ? "Goleiros" : "", descricao: x.descricao ?? "", realizado: "" }]); setVerBib(false); }}>Usar</button></td></tr>
            ))}</tbody></table> : <p className="small muted">Biblioteca de {f.tipo === "goleiros" ? "goleiros" : "campo"} vazia (Futebol &gt; Biblioteca de exercícios).</p>}
          </div>
        )}
        {blocos.map((b, i) => (
          <fieldset key={i} className="req-item stack">
            <div className="form-row">
              <label style={{ gridColumn: "span 2" }}>Exercício {i + 1}{b.exercicio_id ? " (da biblioteca)" : ""}<input value={b.titulo} required maxLength={160} placeholder={f.tipo === "goleiros" ? "Ex.: Queda lateral com recuperação" : "Ex.: Rondo 4x2 com saída para o corredor"} onChange={(e) => muda(i, { titulo: e.target.value })} /></label>
              <label>Minutos<input value={b.minutos} inputMode="numeric" onChange={(e) => muda(i, { minutos: e.target.value })} /></label>
              <label>Categoria<input value={b.categoria} list={`cat-${f.tipo}`} maxLength={60} onChange={(e) => muda(i, { categoria: e.target.value })} /></label>
            </div>
            <div className="form-row">
              {f.tipo === "campo" && <label>Momento do jogo<select value={b.fase} onChange={(e) => muda(i, { fase: e.target.value })}><option value="">-</option>{FASES.map((x) => <option key={x}>{x}</option>)}</select></label>}
              <label>Espaço<input value={b.espaco} maxLength={80} placeholder="30x20 m" onChange={(e) => muda(i, { espaco: e.target.value })} /></label>
              <label>Grupo<input value={b.grupo} maxLength={80} placeholder={f.tipo === "goleiros" ? "Goleiros" : "Todos, titulares, defensores"} onChange={(e) => muda(i, { grupo: e.target.value })} /></label>
              {f.status === "realizada" && <label>Realizado (min)<input value={b.realizado} inputMode="numeric" onChange={(e) => muda(i, { realizado: e.target.value })} /></label>}
            </div>
            <label>Descrição<textarea rows={2} maxLength={2000} value={b.descricao} placeholder="Organização, regras, comportamentos esperados e variações." onChange={(e) => muda(i, { descricao: e.target.value })} /></label>
            <div className="toolbar">
              <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => mover(i, -1)}>Subir</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={i === blocos.length - 1} onClick={() => mover(i, 1)}>Descer</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBlocos((l) => l.filter((_, j) => j !== i))}>Remover</button>
            </div>
          </fieldset>
        ))}
        {!blocos.length && <p className="small muted">Adicione os exercícios da sessão (novos ou da biblioteca).</p>}
        <datalist id={`cat-${f.tipo}`}>{CATEGORIAS[f.tipo].map((c) => <option key={c} value={c} />)}</datalist>
      </div>
      <div className="card"><label>Observações<textarea rows={2} maxLength={2000} value={f.observacoes} placeholder="Atletas poupados, transição, ajustes para o próximo dia." onChange={(e) => set({ observacoes: e.target.value })} /><span className="small" style={{ color: "var(--warning)" }}>Dor ou queixa não vai aqui: este campo é visível a toda a comissão. Registre no DM (Mapa de Dor e Ficha) ou em Fisiologia, Dor durante testes.</span></label></div>
      <div className="toolbar"><button className="btn" disabled={pendente || !f.data}>{pendente ? "Salvando..." : "Salvar sessão"}</button></div>
    </form>
  );
}

export function JogoForm({ inicial, equipes, chave }: {
  inicial: { id: string | null; equipe_id: string; data: string; horario: string | null; adversario: string; mando: string; competicao: string | null; local: string | null; status: string; gols_pro: number | null; gols_contra: number | null };
  equipes: Op[]; chave: string;
}) {
  const [estado, act, pendente] = useActionState(salvarJogoAction, null);
  return (
    <form action={act} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial.id ?? ""} /><input type="hidden" name="chave_envio" value={chave} />
      <div className="form-row">
        <label>Equipe<select name="equipe_id" defaultValue={inicial.equipe_id}>{equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <label>Data<input type="date" name="data" required defaultValue={inicial.data} /></label>
        <label>Horário<input type="time" name="horario" defaultValue={inicial.horario ?? ""} /></label>
        <label>Mando<select name="mando" defaultValue={inicial.mando}><option value="casa">Em casa</option><option value="fora">Fora</option><option value="neutro">Neutro</option></select></label>
      </div>
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Adversário<input name="adversario" required maxLength={120} defaultValue={inicial.adversario} /></label>
        <label>Competição<input name="competicao" maxLength={80} defaultValue={inicial.competicao ?? ""} placeholder="Série D, Goiano" /></label>
        <label>Local<input name="local" maxLength={120} defaultValue={inicial.local ?? ""} /></label>
      </div>
      <div className="form-row">
        <label>Situação<select name="status" defaultValue={inicial.status}><option value="agendado">Agendado</option><option value="realizado">Realizado</option><option value="adiado">Adiado</option><option value="cancelado">Cancelado</option></select></label>
        <label>Gols pró<input name="gols_pro" inputMode="numeric" defaultValue={inicial.gols_pro ?? ""} /></label>
        <label>Gols contra<input name="gols_contra" inputMode="numeric" defaultValue={inicial.gols_contra ?? ""} /></label>
      </div>
      <p className="small muted">O jogo marca o MD da semana na agenda (MD-1, MD, MD+1...).</p>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar jogo"}</button></div>
    </form>
  );
}

export function ExercicioForm({ inicial, equipes, todas }: {
  inicial: (Exercicio & { equipe_id: string | null; jogadores: number | null; series: number | null; objetivo: string | null; regras: string | null; favorito: boolean; arquivado: boolean }) | null;
  equipes: Op[]; todas: boolean;
}) {
  const [estado, act, pendente] = useActionState(salvarExercicioAction, null);
  const [tipo, setTipo] = useState(inicial?.tipo ?? "campo");
  return (
    <form action={act} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial?.id ?? ""} /><input type="hidden" name="tipo" value={tipo} />
      <div className="toolbar">{([["campo", "Campo"], ["goleiros", "Goleiros"]] as const).map(([k, l]) => <button key={k} type="button" className="chip" aria-current={tipo === k ? "true" : undefined} onClick={() => setTipo(k)}>{l}</button>)}</div>
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Nome<input name="titulo" required maxLength={160} defaultValue={inicial?.titulo ?? ""} /></label>
        <label>Equipe<select name="equipe_id" defaultValue={inicial?.equipe_id ?? (todas ? "" : equipes[0]?.id)}>{todas && <option value="">Todas as equipes</option>}{equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
        <label>Categoria<input name="categoria" list={`cat-ex-${tipo}`} maxLength={60} defaultValue={inicial?.categoria ?? ""} /></label>
      </div>
      <div className="form-row">
        {tipo === "campo" && <label>Momento do jogo<select name="fase" defaultValue={inicial?.fase ?? ""}><option value="">-</option>{FASES.map((x) => <option key={x}>{x}</option>)}</select></label>}
        <label>Minutos<input name="minutos" inputMode="numeric" defaultValue={inicial?.minutos ?? ""} /></label>
        <label>Espaço<input name="espaco" maxLength={80} defaultValue={inicial?.espaco ?? ""} /></label>
        <label>Jogadores<input name="jogadores" inputMode="numeric" defaultValue={inicial?.jogadores ?? ""} /></label>
        <label>Séries<input name="series" inputMode="numeric" defaultValue={inicial?.series ?? ""} /></label>
      </div>
      <label>Objetivo<textarea name="objetivo" rows={2} maxLength={1000} defaultValue={inicial?.objetivo ?? ""} /></label>
      <label>Descrição e organização<textarea name="descricao" rows={3} maxLength={2000} defaultValue={inicial?.descricao ?? ""} /></label>
      <label>Regras e variações<textarea name="regras" rows={2} maxLength={2000} defaultValue={inicial?.regras ?? ""} /></label>
      <div className="toolbar">
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="favorito" defaultChecked={inicial?.favorito} /> Favorito</label>
        {inicial && <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="arquivado" defaultChecked={inicial.arquivado} /> Arquivado</label>}
      </div>
      <datalist id={`cat-ex-${tipo}`}>{CATEGORIAS[tipo].map((c) => <option key={c} value={c} />)}</datalist>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar exercício"}</button></div>
    </form>
  );
}
