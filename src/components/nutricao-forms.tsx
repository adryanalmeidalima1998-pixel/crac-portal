"use client";
import { useActionState, useMemo, useState, type ReactNode } from "react";
import {
  atletaAction, cardapioStatusAction, cozinhaAction, parametrosNutricaoAction, salvarCardapioAction, salvarFichaAction, suplementoAction, transferenciaAction, type Estado,
} from "@/server/actions/nutricao";
import { CATEGORIAS_FICHA, PUBLICOS, REFEICOES, ORDEM_REFEICOES, necessidade, unidadesCompativeis } from "@/lib/nutricao/regras";

type Op = { id: string; nome: string };
type Item = { id: string; codigo: string; descricao: string; unidade: string; categoria?: string | null };
const novaChave = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`);
const num = (s: string) => { const t = (s ?? "").trim(); if (!t) return NaN; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
const q = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const ACOES = { cozinha: cozinhaAction, cardapio: cardapioStatusAction, atleta: atletaAction, suplemento: suplementoAction } as const;

/** Formulário de ação com campos como children; "chave" evita gravar duas vezes a mesma confirmação. */
export function FormAcao({ tipo, campos, rotulo, children, inline, perigo, chave, confirmar }: {
  tipo: keyof typeof ACOES; campos: Record<string, string>; rotulo: string; children?: ReactNode; inline?: boolean; perigo?: boolean; chave?: boolean; confirmar?: string;
}) {
  const [estado, act, pendente] = useActionState(ACOES[tipo], null);
  const [k] = useState(novaChave);
  return (
    <form action={act} className={inline ? "toolbar" : "stack"} data-acao={campos.acao ?? campos.para ?? tipo}
      onSubmit={confirmar ? (e) => { if (!window.confirm(confirmar)) e.preventDefault(); } : undefined}>
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {Object.entries(campos).map(([n, v]) => <input key={n} type="hidden" name={n} value={v} />)}
      {chave && <input type="hidden" name="chave" value={k} />}
      {chave && <input type="hidden" name="chave_envio" value={k} />}
      {children}
      <div className={inline ? undefined : "toolbar"}><button className={`btn btn-sm ${perigo ? "btn-danger" : ""}`} disabled={pendente}>{pendente ? "..." : rotulo}</button></div>
    </form>
  );
}

// ---------------------------------------------------------------- ficha de preparo

export type InicialFicha = { id: string; nome: string; categoria: string; rendimento_porcoes: number; porcao_g: number | null; modo_preparo: string | null; ativo: boolean;
  ingredientes: { item_id: string; quantidade: number; unidade: string; observacao: string | null }[] } | null;

export function FichaForm({ inicial, itens }: { inicial: InicialFicha; itens: Item[] }) {
  const [estado, act, pendente] = useActionState(salvarFichaAction, null);
  const [f, setF] = useState({ nome: inicial?.nome ?? "", categoria: inicial?.categoria ?? "prato_principal", rendimento: inicial ? q(inicial.rendimento_porcoes) : "",
    porcao_g: inicial?.porcao_g ? q(inicial.porcao_g) : "", modo_preparo: inicial?.modo_preparo ?? "", ativo: inicial?.ativo ?? true });
  const [ing, setIng] = useState(inicial?.ingredientes.length ? inicial.ingredientes.map((i) => ({ ...i, quantidade: q(i.quantidade), observacao: i.observacao ?? "" }))
    : [{ item_id: "", quantidade: "", unidade: "", observacao: "" }]);
  const cat = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens]);
  const muda = (n: number, p: Partial<(typeof ing)[number]>) => setIng((l) => l.map((x, j) => (j === n ? { ...x, ...p } : x)));
  const dados = JSON.stringify({ nome: f.nome, categoria: f.categoria, rendimento_porcoes: num(f.rendimento) || 0, porcao_g: num(f.porcao_g) || null, modo_preparo: f.modo_preparo, ativo: f.ativo,
    ingredientes: ing.map((i) => ({ item_id: i.item_id, quantidade: num(i.quantidade) || 0, unidade: i.unidade || cat.get(i.item_id)?.unidade || "", observacao: i.observacao })) });
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial?.id ?? ""} />
      <input type="hidden" name="dados_json" value={dados} />
      <div className="card stack">
        <div className="form-row">
          <label style={{ gridColumn: "span 2" }}>Nome<input value={f.nome} required maxLength={120} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Arroz branco, Frango grelhado..." /></label>
          <label>Categoria<select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>{Object.entries(CATEGORIAS_FICHA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Rendimento (porções)<input value={f.rendimento} required inputMode="decimal" onChange={(e) => setF({ ...f, rendimento: e.target.value })} /></label>
        </div>
        <div className="form-row">
          <label>Porção (g)<input value={f.porcao_g} inputMode="decimal" onChange={(e) => setF({ ...f, porcao_g: e.target.value })} /></label>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ficha ativa</label>
        </div>
      </div>
      <div className="card stack">
        <div className="card-head"><h2>Ingredientes</h2><span className="card-note">itens do catálogo do Estoque; quantidade para o rendimento acima</span></div>
        {ing.map((i, n) => {
          const it = cat.get(i.item_id);
          const ok = !it || !i.unidade || unidadesCompativeis(i.unidade, it.unidade);
          return (
            <fieldset key={n} className="req-item form-row">
              <label style={{ gridColumn: "span 2" }}>Item do Estoque
                <select value={i.item_id} required onChange={(e) => muda(n, { item_id: e.target.value, unidade: cat.get(e.target.value)?.unidade ?? "" })}>
                  <option value="" disabled>Escolha</option>{itens.map((x) => <option key={x.id} value={x.id}>{x.descricao} ({x.unidade}) · {x.codigo}</option>)}
                </select>
              </label>
              <label>Quantidade<input value={i.quantidade} required inputMode="decimal" onChange={(e) => muda(n, { quantidade: e.target.value })} /></label>
              <label>Unidade<input value={i.unidade} required maxLength={10} list="unidades-ficha" onChange={(e) => muda(n, { unidade: e.target.value })} />
                {!ok && <span className="small neg">não converte para {it!.unidade}</span>}</label>
              <label>Observação<input value={i.observacao} maxLength={200} onChange={(e) => muda(n, { observacao: e.target.value })} /></label>
              {ing.length > 1 && <div style={{ alignSelf: "end" }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => setIng((l) => l.filter((_, j) => j !== n))}>Tirar</button></div>}
            </fieldset>
          );
        })}
        <datalist id="unidades-ficha"><option value="kg" /><option value="g" /><option value="l" /><option value="ml" /><option value="un" /></datalist>
        <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setIng((l) => [...l, { item_id: "", quantidade: "", unidade: "", observacao: "" }])}>Adicionar ingrediente</button></div>
        <p className="small muted">Ingrediente que não está no catálogo: peça ao almoxarifado para cadastrar o item (Estoque &gt; Itens). g converte para kg e ml para l.</p>
      </div>
      <div className="card"><label>Modo de preparo<textarea rows={4} maxLength={8000} value={f.modo_preparo} onChange={(e) => setF({ ...f, modo_preparo: e.target.value })} /></label></div>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : inicial ? "Salvar ficha" : "Criar ficha"}</button></div>
    </form>
  );
}

// ---------------------------------------------------------------- cardápio

type FichaOp = { id: string; nome: string; categoria: string; rendimento_porcoes: number; ingredientes: { item_id: string; descricao: string; quantidade: number; unidade: string; unidade_item: string }[] };
export type InicialCardapio = { id: string | null; data: string; publico: string; observacao: string | null;
  refeicoes: { tipo: string; horario: string | null; porcoes_previstas: number; preparos: { ficha_id: string; porcoes: number }[] }[] };

export function CardapioForm({ inicial, fichas, chave }: { inicial: InicialCardapio; fichas: FichaOp[]; chave: string }) {
  const [estado, act, pendente] = useActionState(salvarCardapioAction, null);
  const [cab, setCab] = useState({ data: inicial.data, publico: inicial.publico, observacao: inicial.observacao ?? "" });
  const [refs, setRefs] = useState(inicial.refeicoes.length ? inicial.refeicoes.map((r) => ({ ...r, horario: r.horario ?? "", porcoes_previstas: String(r.porcoes_previstas),
    preparos: r.preparos.map((p) => ({ ficha_id: p.ficha_id, porcoes: String(p.porcoes) })) }))
    : [{ tipo: "almoco", horario: "12:00", porcoes_previstas: "", preparos: [{ ficha_id: "", porcoes: "" }] }]);
  const fx = useMemo(() => new Map(fichas.map((f) => [f.id, f])), [fichas]);
  const mudaRef = (n: number, p: Partial<(typeof refs)[number]>) => setRefs((l) => l.map((x, j) => (j === n ? { ...x, ...p } : x)));
  const mudaPrep = (n: number, k: number, p: Partial<{ ficha_id: string; porcoes: string }>) =>
    mudaRef(n, { preparos: refs[n].preparos.map((x, j) => (j === k ? { ...x, ...p } : x)) });
  // Prévia da necessidade por item (o servidor recalcula).
  const prev = new Map<string, { descricao: string; unidade: string; total: number }>();
  for (const r of refs) for (const p of r.preparos) {
    const f = fx.get(p.ficha_id); const por = Number(p.porcoes || r.porcoes_previstas);
    if (!f || !(por > 0)) continue;
    for (const i of f.ingredientes) {
      try {
        const v = necessidade(i.quantidade, i.unidade, i.unidade_item, f.rendimento_porcoes, por);
        const a = prev.get(i.item_id) ?? { descricao: i.descricao, unidade: i.unidade_item, total: 0 };
        a.total = Math.round((a.total + v) * 1000) / 1000; prev.set(i.item_id, a);
      } catch { /* unidade inválida: o servidor avisa */ }
    }
  }
  const dados = JSON.stringify({ ...cab, refeicoes: refs.map((r) => ({ tipo: r.tipo, horario: r.horario, porcoes_previstas: Number(r.porcoes_previstas) || 0,
    preparos: r.preparos.map((p) => ({ ficha_id: p.ficha_id, porcoes: Number(p.porcoes || r.porcoes_previstas) || 0 })) })) });
  const livres = ORDEM_REFEICOES.filter((t) => !refs.some((r) => r.tipo === t));
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      <input type="hidden" name="dados_json" value={dados} />
      <div className="card form-row">
        <label>Data<input type="date" value={cab.data} required onChange={(e) => setCab({ ...cab, data: e.target.value })} /></label>
        <label>Público<select value={cab.publico} onChange={(e) => setCab({ ...cab, publico: e.target.value })}>{Object.entries(PUBLICOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label style={{ gridColumn: "span 2" }}>Observação<input value={cab.observacao} maxLength={1000} onChange={(e) => setCab({ ...cab, observacao: e.target.value })} /></label>
      </div>
      {refs.map((r, n) => (
        <div key={n} className="card stack">
          <div className="form-row">
            <label>Refeição<select value={r.tipo} onChange={(e) => mudaRef(n, { tipo: e.target.value })}>{ORDEM_REFEICOES.filter((t) => t === r.tipo || livres.includes(t)).map((t) => <option key={t} value={t}>{REFEICOES[t]}</option>)}</select></label>
            <label>Horário<input type="time" value={r.horario} onChange={(e) => mudaRef(n, { horario: e.target.value })} /></label>
            <label>Porções previstas<input value={r.porcoes_previstas} required inputMode="numeric" onChange={(e) => mudaRef(n, { porcoes_previstas: e.target.value })} /></label>
            {refs.length > 1 && <div style={{ alignSelf: "end" }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => setRefs((l) => l.filter((_, j) => j !== n))}>Tirar refeição</button></div>}
          </div>
          {r.preparos.map((p, k) => (
            <div key={k} className="form-row">
              <label style={{ gridColumn: "span 2" }}>Ficha de preparo
                <select value={p.ficha_id} required onChange={(e) => mudaPrep(n, k, { ficha_id: e.target.value })}>
                  <option value="" disabled>Escolha</option>{fichas.map((f) => <option key={f.id} value={f.id}>{f.nome} · {CATEGORIAS_FICHA[f.categoria]}</option>)}
                </select>
              </label>
              <label>Porções desta ficha<input value={p.porcoes} inputMode="numeric" placeholder={r.porcoes_previstas || "todas"} onChange={(e) => mudaPrep(n, k, { porcoes: e.target.value })} /></label>
              {r.preparos.length > 1 && <div style={{ alignSelf: "end" }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => mudaRef(n, { preparos: r.preparos.filter((_, j) => j !== k) })}>Tirar</button></div>}
            </div>
          ))}
          <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => mudaRef(n, { preparos: [...r.preparos, { ficha_id: "", porcoes: "" }] })}>Adicionar ficha</button></div>
        </div>
      ))}
      {livres.length > 0 && <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setRefs((l) => [...l, { tipo: livres[0], horario: "", porcoes_previstas: "", preparos: [{ ficha_id: "", porcoes: "" }] }])}>Adicionar refeição</button></div>}
      {prev.size > 0 && (
        <div className="card table-wrap">
          <div className="card-head"><h2>Necessidade de alimentos</h2><span className="card-note">ficha x porções / rendimento, na unidade do Estoque</span></div>
          <table><tbody>{[...prev.values()].sort((a, b) => a.descricao.localeCompare(b.descricao)).map((x) => <tr key={x.descricao}><td>{x.descricao}</td><td className="num">{q(x.total)} {x.unidade}</td></tr>)}</tbody></table>
        </div>
      )}
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : inicial.id ? "Salvar cardápio" : "Criar cardápio"}</button></div>
    </form>
  );
}

// ---------------------------------------------------------------- cozinha

export function AbastecerForm({ dia, itens }: { dia: string; itens: { item_id: string; descricao: string; unidade: string; transferir: number; almoxarifado: number }[] }) {
  const [estado, act, pendente] = useActionState(cozinhaAction, null);
  const [k] = useState(novaChave);
  const [qs, setQs] = useState(Object.fromEntries(itens.map((i) => [i.item_id, q(i.transferir)])));
  return (
    <form action={act} className="stack" data-acao="abastecer">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="acao" value="abastecer" /><input type="hidden" name="dia" value={dia} /><input type="hidden" name="chave" value={k} />
      <input type="hidden" name="itens_json" value={JSON.stringify(itens.map((i) => ({ item_id: i.item_id, quantidade: qs[i.item_id] ?? "0" })))} />
      <div className="form-row">
        {itens.map((i) => (
          <label key={i.item_id}>{i.descricao} ({i.unidade}) <span className="small muted">almox. {q(i.almoxarifado)}</span>
            <input value={qs[i.item_id]} inputMode="decimal" onChange={(e) => setQs({ ...qs, [i.item_id]: e.target.value })} aria-label={`Transferir ${i.descricao}`} />
          </label>
        ))}
      </div>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "..." : "Transferir do almoxarifado para a cozinha"}</button></div>
    </form>
  );
}

export function ProducaoForm({ dia, refeicaoId, porcoes, ingredientes }: {
  dia: string; refeicaoId: string; porcoes: number; ingredientes: { item_id: string; descricao: string; unidade: string; previsto: number; cozinha: number }[];
}) {
  const [estado, act, pendente] = useActionState(cozinhaAction, null);
  const [k] = useState(novaChave);
  const [it, setIt] = useState(Object.fromEntries(ingredientes.map((i) => [i.item_id, { consumo: q(i.previsto), perda: "" }])));
  const [sobra, setSobra] = useState("0");
  return (
    <form action={act} className="stack" data-acao="confirmar">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="acao" value="confirmar" /><input type="hidden" name="dia" value={dia} /><input type="hidden" name="refeicao_id" value={refeicaoId} /><input type="hidden" name="chave" value={k} />
      <input type="hidden" name="itens_json" value={JSON.stringify(ingredientes.map((i) => ({ item_id: i.item_id, consumo: it[i.item_id].consumo, perda: it[i.item_id].perda })))} />
      <div className="table-wrap"><table>
        <thead><tr><th>Ingrediente</th><th className="num">Previsto</th><th className="num">Na cozinha</th><th>Consumo real</th><th>Perda de insumo</th></tr></thead>
        <tbody>{ingredientes.map((i) => (
          <tr key={i.item_id}>
            <td>{i.descricao}</td><td className="num">{q(i.previsto)} {i.unidade}</td><td className={`num ${i.cozinha < i.previsto ? "neg" : ""}`}>{q(i.cozinha)} {i.unidade}</td>
            <td><input value={it[i.item_id].consumo} inputMode="decimal" style={{ width: 100 }} aria-label={`Consumo de ${i.descricao}`} onChange={(e) => setIt({ ...it, [i.item_id]: { ...it[i.item_id], consumo: e.target.value } })} /></td>
            <td><input value={it[i.item_id].perda} inputMode="decimal" style={{ width: 100 }} placeholder="0" aria-label={`Perda de ${i.descricao}`} onChange={(e) => setIt({ ...it, [i.item_id]: { ...it[i.item_id], perda: e.target.value } })} /></td>
          </tr>
        ))}</tbody>
      </table></div>
      <div className="form-row">
        <label>Porções servidas<input name="porcoes_servidas" required inputMode="numeric" defaultValue={porcoes} /></label>
        <label>Sobra (porções)<input name="sobra_porcoes" inputMode="numeric" value={sobra} onChange={(e) => setSobra(e.target.value)} /></label>
        <label>Destino da sobra<select name="sobra_destino" defaultValue="" required={Number(sobra) > 0}><option value="">-</option><option value="reaproveitada">Reaproveitada</option><option value="doada">Doada</option><option value="descartada">Descartada</option></select></label>
        <label>Comida pronta descartada (kg)<input name="descarte_kg" inputMode="decimal" defaultValue="0" /></label>
      </div>
      <label>Observação<input name="observacao" maxLength={1000} /></label>
      <p className="small muted">O consumo real baixa o estoque da cozinha. A perda de insumo é baixada à parte (não entra no consumo). Sobra e descarte de comida pronta são só registro: não baixam de novo.</p>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Confirmando..." : "Confirmar preparo"}</button></div>
    </form>
  );
}

export function ParametrosNutricaoForm({ p, locais, centros }: { p: { local_cozinha_id: string | null; local_almoxarifado_id: string | null; local_suplementos_id: string | null; centro_custo_id: string | null }; locais: Op[]; centros: Op[] }) {
  const [estado, act, pendente] = useActionState(parametrosNutricaoAction, null);
  const sel = (name: string, v: string | null, ops: Op[], vazio?: string) => (
    <select name={name} defaultValue={v ?? ""} required={!vazio}>{vazio !== undefined ? <option value="">{vazio}</option> : <option value="" disabled>Escolha</option>}{ops.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
  );
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <div className="form-row">
        <label>Local da cozinha{sel("local_cozinha_id", p.local_cozinha_id, locais)}</label>
        <label>Almoxarifado (origem das transferências){sel("local_almoxarifado_id", p.local_almoxarifado_id, locais)}</label>
        <label>Local dos suplementos{sel("local_suplementos_id", p.local_suplementos_id, locais)}</label>
        <label>Centro de custo da alimentação{sel("centro_custo_id", p.centro_custo_id, centros, "Não definido")}</label>
      </div>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar"}</button></div>
    </form>
  );
}

export function TransferenciaForm({ itens, locais, hoje, chave }: { itens: Item[]; locais: Op[]; hoje: string; chave: string }) {
  const [estado, act, pendente] = useActionState(transferenciaAction, null);
  return (
    <form action={act} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Item<select name="item_id" required defaultValue=""><option value="" disabled>Escolha</option>{itens.map((i) => <option key={i.id} value={i.id}>{i.descricao} ({i.unidade}) · {i.codigo}</option>)}</select></label>
        <label>Quantidade<input name="quantidade" required inputMode="decimal" /></label>
        <label>Lote (se o item exige)<input name="lote" maxLength={40} /></label>
      </div>
      <div className="form-row">
        <label>De<select name="de_local_id" required defaultValue=""><option value="" disabled>Origem</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label>Para<select name="para_local_id" required defaultValue=""><option value="" disabled>Destino</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label>Data<input type="date" name="data_movimento" defaultValue={hoje} required /></label>
        <label>Observação<input name="observacao" maxLength={500} /></label>
      </div>
      <p className="small muted">Saída na origem e entrada no destino na mesma operação. O saldo da origem é conferido na hora.</p>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Transferindo..." : "Transferir"}</button></div>
    </form>
  );
}
