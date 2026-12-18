"use client";
import { useActionState, useMemo, useState } from "react";
import { salvarRequisicaoAction } from "@/server/actions/compras";
import type { Prefill } from "@/lib/assistente/parametros";
import {textoDDL} from "@/lib/ddl";
import { dividirAtendimento, valorCompra } from "@/lib/compras/requisicoes";

type Op = { id: string; nome: string };
type Catalogo = { id: string; codigo: string; descricao: string; unidade: string; custo_referencia: number | null; locais: { local_id: string; local: string; disponivel: number }[] };
type Linha = {
  modo: "catalogo" | "livre"; item_id: string; descricao: string; unidade: string; quantidade: string; valor: string; centro_custo_id: string;
  justificativa: string; data_necessidade: string; usar_estoque: boolean; local_atendimento_id: string;
};
export type InicialRequisicao = {destino?:string|null;vinculo?:string|null;fonte_id?:string|null;rubrica_id?:string|null;
  id: string; entidade_id: string; area_id: string; data_necessidade: string; prioridade: string; justificativa: string;
  itens: { item_id: string | null; descricao: string; unidade: string; quantidade: number; valor_unitario_estimado: number | null; centro_custo_id: string;
    justificativa: string | null; data_necessidade: string | null; qtd_estoque: number; local_atendimento_id: string | null }[];
};

const num = (s: string) => { const t = s.trim(); if (!t) return NaN; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
const br = (v: number, d = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Nova requisição ou ajuste de rascunho/devolvida: vários itens, catálogo ou descrição livre, atendimento pelo almoxarifado. */
export function RequisicaoForm({ chave, hoje, opcoes, inicial, manutencao, sugestao }: {
  sugestao?: Prefill;
  chave: string; hoje: string; inicial: InicialRequisicao | null;
  /** Requisição aberta por uma ordem de manutenção: nasce vinculada a ela. */
  manutencao?: { id: string; numero: string; titulo: string; local: string | null } | null;
  opcoes: { prazos?:Awaited<ReturnType<typeof import("@/server/compras/opcoes").opcoesRequisicao>>["prazos"]; recursos?:Op[]; entidades: (Op & { curto: string })[]; centros: Op[]; catalogo: Catalogo[] };
}) {
  const [estado, acao, pendente] = useActionState(salvarRequisicaoAction, null);
  const [entidade,Ent]=useState(inicial?.entidade_id??opcoes.entidades[0]?.id);
  const [fonte,Fonte]=useState(inicial?.fonte_id??null);
  const [area, setArea] = useState(inicial?.area_id ?? "");
  const vazia = (): Linha => ({ modo: "livre", item_id: "", descricao: "", unidade: "un", quantidade: "", valor: "", centro_custo_id: area, justificativa: "",
    data_necessidade: "", usar_estoque: false, local_atendimento_id: "" });
  const [linhas, setLinhas] = useState<Linha[]>(
    inicial?.itens.length
      ? inicial.itens.map((i) => ({
          modo: i.item_id ? "catalogo" : "livre", item_id: i.item_id ?? "", descricao: i.descricao, unidade: i.unidade, quantidade: qbr(i.quantidade),
          valor: i.valor_unitario_estimado != null ? br(i.valor_unitario_estimado) : "", centro_custo_id: i.centro_custo_id, justificativa: i.justificativa ?? "",
          data_necessidade: i.data_necessidade ?? "", usar_estoque: i.qtd_estoque > 0, local_atendimento_id: i.local_atendimento_id ?? "",
        }))
      : [sugestao?{...vazia(),descricao:sugestao.produto,unidade:sugestao.unidade,quantidade:qbr(sugestao.quantidade)}:vazia()],
  );
  const cat = useMemo(() => new Map(opcoes.catalogo.map((c) => [c.id, c])), [opcoes.catalogo]);
  const muda = (i: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  // Prévia da divisão (o servidor refaz com o saldo do momento ao salvar e ao aprovar).
  const previas = linhas.map((l) => {
    const q = num(l.quantidade);
    if (!(q > 0)) return null;
    const c = l.item_id ? cat.get(l.item_id) : null;
    const disp = l.usar_estoque && c ? c.locais.find((x) => x.local_id === l.local_atendimento_id)?.disponivel ?? 0 : 0;
    return dividirAtendimento(q, disp, l.usar_estoque && !!c && !!l.local_atendimento_id);
  });
  const total = valorCompra(linhas.map((l, i) => ({ qtd_compra: previas[i]?.qtd_compra ?? 0, valor_unitario_estimado: num(l.valor) || 0 })));
  const json = JSON.stringify(linhas.map((l) => ({
    item_id: l.modo === "catalogo" ? l.item_id || null : null, descricao: l.descricao, unidade: l.unidade, quantidade: l.quantidade,
    valor_unitario_estimado: l.valor, centro_custo_id: l.centro_custo_id, justificativa: l.justificativa, data_necessidade: l.data_necessidade,
    usar_estoque: l.modo === "catalogo" && l.usar_estoque, local_atendimento_id: l.modo === "catalogo" && l.usar_estoque ? l.local_atendimento_id : null,
  })));

  return (
    <form action={acao} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      {sugestao && <p className="alert alert-info">Sugestão do Assistente CRAC: confira o item e a quantidade, selecione a área e complete os campos. Nada foi gravado.</p>}
      <input type="hidden" name="id" value={inicial?.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      {manutencao && <input type="hidden" name="manutencao_id" value={manutencao.id} />}
      {manutencao && <p className="small"><span className="badge badge-info">Manutenção</span> Requisição da ordem {manutencao.numero} ({manutencao.titulo}): ao salvar, fica vinculada a ela e o custo da compra aparece na ordem.</p>}
      <input type="hidden" name="itens_json" value={json} />
      <div className="card stack">
        <h2>Solicitação</h2>
        <div className="form-row">
          {opcoes.entidades.length > 1 ? (
            <label>Entidade
              <select name="entidade_id" onChange={e=>Ent(e.target.value)} defaultValue={inicial?.entidade_id ?? opcoes.entidades[0]?.id}>
                {opcoes.entidades.map((e) => <option key={e.id} value={e.id}>{e.curto}</option>)}
              </select>
            </label>
          ) : <input type="hidden" name="entidade_id" value={inicial?.entidade_id ?? opcoes.entidades[0]?.id ?? ""} />}
          <label>Área solicitante
            <select name="area_id" required value={area} onChange={(e) => {
              const novo = e.target.value;
              setLinhas((ls) => ls.map((l) => (!l.centro_custo_id || l.centro_custo_id === area ? { ...l, centro_custo_id: novo } : l)));
              setArea(novo);
            }}>
              <option value="" disabled>Escolha</option>
              {opcoes.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <label>Data de necessidade<input type="date" name="data_necessidade" required min={hoje} defaultValue={inicial?.data_necessidade ?? ""} /></label>
          <label>Prioridade
            <select name="prioridade" defaultValue={inicial?.prioridade ?? "normal"}>
              <option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option>
            </select>
          </label>
        </div>
        <div className="form-row"><label>Local de entrega<input name="destino" required defaultValue={inicial?.destino??""}/></label><label>Partida, manutenção ou cardápio<input name="vinculo" placeholder="Referência interna" defaultValue={inicial?.vinculo??""}/></label>
<label>Fonte e rubrica<select name="origem_recurso" onChange={e=>Fonte(e.target.value.split("/")[0]||null)} defaultValue={inicial?.fonte_id?inicial.fonte_id+"/"+(inicial.rubrica_id??""):""}><option value="">Sem vinculação específica</option>{opcoes.recursos?.map(x=><option key={x.id} value={x.id}>{x.nome}</option>)}</select></label></div>
<section aria-live="polite"><b>Condições para informar ao fornecedor</b>
{["material","servico"].map(n=>{
 const r=opcoes.prazos?.find(p=>p.entidade_id===entidade&&p.fonte_id===fonte&&p.natureza===n&&+p.minimo<=total&&+p.maximo>=total);
 return <p key={n}>{n==="material"?"Material":"Serviço"} · {total<=0?"Informe o valor estimado":r?textoDDL({...r,feriados:[]})+" · mínimo de "+r.propostas+" propostas":"Sem política vigente para essa combinação"}</p>
})}<a target="_blank" href="/compras/politicas">Ver políticas e exceções</a></section>
        <label>Justificativa<textarea name="justificativa" rows={2} required minLength={5} maxLength={2000} defaultValue={inicial?.justificativa ?? (manutencao ? `Manutenção ${manutencao.numero}: ${manutencao.titulo}${manutencao.local ? ` (${manutencao.local})` : ""}.` : sugestao?.finalidade==="proximo_jogo"?"Material para o próximo jogo.":"")}
          placeholder="Para que serve a compra e por que agora" /></label>
      </div>

      <div className="card stack">
        <div className="card-head"><h2>Itens</h2><span className="card-note">Valor estimado a comprar: <strong>R$ {br(total)}</strong></span></div>
        {linhas.map((l, i) => {
          const c = l.item_id ? cat.get(l.item_id) : null;
          const pv = previas[i];
          return (
            <fieldset key={i} className="req-item">
              <legend>Item {i + 1}</legend>
              <div className="toolbar">
                <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <input type="radio" checked={l.modo === "catalogo"} onChange={() => muda(i, { modo: "catalogo" })} /> Item do catálogo
                </label>
                <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <input type="radio" checked={l.modo === "livre"} onChange={() => muda(i, { modo: "livre", item_id: "", usar_estoque: false, local_atendimento_id: "" })} /> Descrição livre
                </label>
                {linhas.length > 1 && <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }} onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>Remover item</button>}
              </div>
              <div className="form-row">
                {l.modo === "catalogo" ? (
                  <label style={{ gridColumn: "span 2" }}>Item do catálogo
                    <select value={l.item_id} required onChange={(e) => {
                      const x = cat.get(e.target.value);
                      muda(i, { item_id: e.target.value, descricao: x?.descricao ?? "", unidade: x?.unidade ?? "un",
                        valor: l.valor || (x?.custo_referencia ? br(x.custo_referencia) : ""),
                        local_atendimento_id: x?.locais.find((s) => s.disponivel > 0)?.local_id ?? "" });
                    }}>
                      <option value="" disabled>Escolha</option>
                      {opcoes.catalogo.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.descricao}</option>)}
                    </select>
                  </label>
                ) : (
                  <label style={{ gridColumn: "span 2" }}>Descrição<input value={l.descricao} required minLength={2} maxLength={300} onChange={(e) => muda(i, { descricao: e.target.value })} /></label>
                )}
                <label>Quantidade<input value={l.quantidade} inputMode="decimal" required onChange={(e) => muda(i, { quantidade: e.target.value })} /></label>
                <label>Unidade<input value={l.unidade} required maxLength={10} readOnly={l.modo === "catalogo"} onChange={(e) => muda(i, { unidade: e.target.value })} /></label>
                <label>Valor unit. estimado (R$)<input value={l.valor} inputMode="decimal" placeholder="0,00" onChange={(e) => muda(i, { valor: e.target.value })} /></label>
              </div>
              <div className="form-row">
                <label>Centro de custo
                  <select value={l.centro_custo_id} required onChange={(e) => muda(i, { centro_custo_id: e.target.value })}>
                    <option value="" disabled>Escolha</option>
                    {opcoes.centros.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                  </select>
                </label>
                <label>Necessário até (se diferente)<input type="date" value={l.data_necessidade} min={hoje} onChange={(e) => muda(i, { data_necessidade: e.target.value })} /></label>
                <label>Justificativa do item<input value={l.justificativa} maxLength={1000} placeholder="Opcional" onChange={(e) => muda(i, { justificativa: e.target.value })} /></label>
              </div>
              {c && (
                <div className="saldo-box">
                  <strong>Saldo no almoxarifado</strong>
                  {c.locais.length ? (
                    <ul>{c.locais.map((s) => <li key={s.local_id}>{s.local}: <strong>{qbr(s.disponivel)}</strong> {c.unidade} disponível</li>)}</ul>
                  ) : <span className="small muted">Sem saldo em nenhum local.</span>}
                  {c.locais.some((s) => s.disponivel > 0) && (
                    <div className="toolbar">
                      <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <input type="checkbox" checked={l.usar_estoque} onChange={(e) => muda(i, { usar_estoque: e.target.checked })} /> Atender pelo almoxarifado e comprar só o que faltar
                      </label>
                      {l.usar_estoque && (
                        <select value={l.local_atendimento_id} onChange={(e) => muda(i, { local_atendimento_id: e.target.value })} aria-label="Local de atendimento">
                          {c.locais.filter((s) => s.disponivel > 0).map((s) => <option key={s.local_id} value={s.local_id}>{s.local}</option>)}
                        </select>
                      )}
                    </div>
                  )}
                  {pv && (
                    <p className="small">
                      {pv.qtd_estoque > 0 && <><span className="badge badge-ok">{qbr(pv.qtd_estoque)} {c.unidade} do almoxarifado</span>{" "}</>}
                      {pv.qtd_compra > 0 ? <span className="badge badge-atencao">{qbr(pv.qtd_compra)} {c.unidade} a comprar</span> : <span className="badge badge-muted">nada a comprar</span>}
                    </p>
                  )}
                </div>
              )}
            </fieldset>
          );
        })}
        <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinhas((ls) => [...ls, vazia()])}>Adicionar item</button></div>
        <p className="small muted">O valor estimado é obrigatório para o que vai ser comprado; o que sai do almoxarifado não precisa. Os anexos entram depois de salvar.</p>
      </div>

      <div className="toolbar">
        <button className="btn" name="enviar" value="1" disabled={pendente}>{pendente ? "Salvando..." : "Salvar e enviar para aprovação"}</button>
        <button className="btn btn-ghost" name="enviar" value="0" disabled={pendente}>Salvar rascunho</button>
        <a className="btn btn-ghost" href={inicial ? `/compras/requisicoes/${inicial.id}` : "/compras/requisicoes"}>Cancelar</a>
      </div>
    </form>
  );
}
