"use client";
import { useActionState, useState } from "react";
import { salvarPedidoAction } from "@/server/actions/pedidos";
import { apurarPedido, conferirDireto, exigeCotacao, type ParametrosCompra } from "@/lib/compras/pedidos";

type Op = { id: string; nome: string };
type Rateio = { centro_custo_id: string; percentual: string };
type Linha = {
  requisicao_item_id: string | null; origem: string | null; saldo: number | null; item_id: string; descricao: string; unidade: string;
  quantidade: string; valor: string; desconto: string; rateio: Rateio[];
};
type Cot = { fornecedor_id: string; valor_total: string; prazo_entrega_dias: string; condicao_pagamento: string; validade: string; observacao: string; escolhida: boolean };

export type InicialPedido = {
  id: string | null; natureza?: "material" | "servico"; entidade_id: string; fornecedor_id: string; prazo_entrega: string | null; condicao_pagamento: string; observacao: string | null;
  frete: number; desconto_geral: number; justificativa_direto: string | null; cotacao_justificativa: string | null;
  itens: { requisicao_item_id: string | null; origem: string | null; saldo: number | null; item_id: string | null; descricao: string; unidade: string; quantidade: number;
    valor_unitario: number | null; desconto: number; rateio: { centro_custo_id: string; percentual: number }[] }[];
  cotacoes: { fornecedor_id: string; valor_total: number; prazo_entrega_dias: number | null; condicao_pagamento: string | null; validade: string | null; observacao: string | null; escolhida: boolean }[];
};

const num = (s: string) => { const t = (s ?? "").trim(); if (!t) return NaN; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
const br = (v: number, d = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: Math.max(d, 4) });
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const z0 = (v: number) => (Number.isFinite(v) ? v : 0);

/** Novo pedido (direto ou de requisições aprovadas) ou ajuste de rascunho/devolvido. Totais conferidos de novo no servidor. */
export function PedidoForm({ chave, inicial, opcoes }: {
  chave: string; inicial: InicialPedido;
  opcoes: { prazos:{entidade:string;natureza:string;valor:string;de:number;ate:number}[]; entidades: Op[]; fornecedores: (Op & { documento: string | null })[]; cotaveis: Op[]; centros: Op[]; catalogo: { id: string; codigo: string; descricao: string; unidade: string; custo_referencia: number | null }[]; parametros: ParametrosCompra };
}) {
  const [estado, acao, pendente] = useActionState(salvarPedidoAction, null);
  const [cab, setCab] = useState({
    natureza: inicial.natureza ?? "material", entidade_id: inicial.entidade_id, fornecedor_id: inicial.fornecedor_id, prazo_entrega: inicial.prazo_entrega ?? "", condicao_pagamento: inicial.condicao_pagamento,
    observacao: inicial.observacao ?? "", frete: inicial.frete ? br(inicial.frete) : "", desconto_geral: inicial.desconto_geral ? br(inicial.desconto_geral) : "",
    justificativa_direto: inicial.justificativa_direto ?? "", cotacao_justificativa: inicial.cotacao_justificativa ?? "",
  });
  const vazia = (): Linha => ({ requisicao_item_id: null, origem: null, saldo: null, item_id: "", descricao: "", unidade: "un", quantidade: "", valor: "", desconto: "",
    rateio: [{ centro_custo_id: "", percentual: "100" }] });
  const [linhas, setLinhas] = useState<Linha[]>(inicial.itens.length ? inicial.itens.map((i) => ({
    requisicao_item_id: i.requisicao_item_id, origem: i.origem, saldo: i.saldo, item_id: i.item_id ?? "", descricao: i.descricao, unidade: i.unidade,
    quantidade: qbr(i.quantidade), valor: i.valor_unitario != null ? br(i.valor_unitario) : "", desconto: i.desconto ? br(i.desconto) : "",
    rateio: i.rateio.map((r) => ({ centro_custo_id: r.centro_custo_id, percentual: String(r.percentual).replace(".", ",") })),
  })) : [vazia()]);
  const [cots, setCots] = useState<Cot[]>(inicial.cotacoes.map((c) => ({
    fornecedor_id: c.fornecedor_id, valor_total: br(c.valor_total), prazo_entrega_dias: c.prazo_entrega_dias != null ? String(c.prazo_entrega_dias) : "",
    condicao_pagamento: c.condicao_pagamento ?? "", validade: c.validade ?? "", observacao: c.observacao ?? "", escolhida: c.escolhida,
  })));
  const muda = (i: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const mudaRateio = (i: number, k: number, p: Partial<Rateio>) => muda(i, { rateio: linhas[i].rateio.map((r, j) => (j === k ? { ...r, ...p } : r)) });
  const mudaCot = (i: number, p: Partial<Cot>) => setCots((cs) => cs.map((c, j) => (j === i ? { ...c, ...p } : p.escolhida ? { ...c, escolhida: false } : c)));

  const daRequisicao = linhas.some((l) => l.requisicao_item_id);
  const ap = apurarPedido(
    linhas.map((l) => ({ quantidade: z0(num(l.quantidade)), valor_unitario: z0(num(l.valor)), desconto: z0(num(l.desconto)),
      rateio: l.rateio.map((r) => ({ centro_custo_id: r.centro_custo_id || "?", percentual: z0(num(r.percentual)) })) })),
    z0(num(cab.frete)), z0(num(cab.desconto_geral)),
  );
  const total = ap.ok ? ap.a.total : 0;
  const par = opcoes.parametros;
  const exige = exigeCotacao(par, total);
  const avisoDireto = !daRequisicao ? conferirDireto(par, total, cab.justificativa_direto) : null;

  const json = JSON.stringify({
    ...cab, frete: z0(num(cab.frete)), desconto_geral: z0(num(cab.desconto_geral)),
    itens: linhas.map((l) => ({
      requisicao_item_id: l.requisicao_item_id, item_id: l.item_id || null, descricao: l.descricao, unidade: l.unidade,
      quantidade: num(l.quantidade), valor_unitario: num(l.valor), desconto: z0(num(l.desconto)),
      rateio: l.rateio.map((r) => ({ centro_custo_id: r.centro_custo_id, percentual: num(r.percentual) })),
    })),
    cotacoes: cots.map((c) => ({ ...c, valor_total: num(c.valor_total), prazo_entrega_dias: c.prazo_entrega_dias })),
  });

  return (
    <form action={acao} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial.id ?? ""} />
      <input type="hidden" name="chave_envio" value={chave} />
      <input type="hidden" name="dados_json" value={json} />

      <div className="card stack">
        <h2>Fornecedor e condições</h2>
        <div className="form-row">
          {opcoes.entidades.length > 1 && (
            <label>Entidade<select value={cab.entidade_id} disabled={daRequisicao} onChange={(e) => setCab({ ...cab, entidade_id: e.target.value })}>
              {opcoes.entidades.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
          )}
          <label style={{ gridColumn: "span 2" }}>Fornecedor
            <select value={cab.fornecedor_id} required onChange={(e) => setCab({ ...cab, fornecedor_id: e.target.value })}>
              <option value="" disabled>Escolha</option>
              {opcoes.fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}{f.documento ? ` · ${f.documento}` : ""}</option>)}
            </select>
          </label>
          <label>Natureza
            <select value={cab.natureza} onChange={(e) => setCab({ ...cab, natureza: e.target.value as "material" | "servico" })}>
              <option value="material">Material (entra no estoque)</option><option value="servico">Serviço (aceite, sem estoque)</option>
            </select>
          </label>
          <label>Prazo de entrega<input type="date" value={cab.prazo_entrega} onChange={(e) => setCab({ ...cab, prazo_entrega: e.target.value })} /></label>
          <datalist id="prazos">{[...new Set(opcoes.prazos.filter(r=>r.entidade===cab.entidade_id&&r.natureza===cab.natureza&&total/100>=r.de&&total/100<=r.ate).map(r=>r.valor))].map(v=><option key={v} value={v}/>)}</datalist>
          <label>Condição de pagamento<input list="prazos" value={cab.condicao_pagamento} required maxLength={200} placeholder="Consultar DDL vigente" onChange={(e) => setCab({ ...cab, condicao_pagamento: e.target.value })} /></label>
        </div>
        {opcoes.fornecedores.length === 0 && <p className="small neg">Nenhum parceiro com o papel de fornecedor. Cadastre em Compras &gt; Fornecedores.</p>}
        <label>Observação ao fornecedor<textarea rows={2} maxLength={2000} value={cab.observacao} onChange={(e) => setCab({ ...cab, observacao: e.target.value })} /></label>
        {!daRequisicao && (
          <div className="saldo-box">
            <strong>Pedido direto (sem requisição)</strong>
            <span className="small">
              {par.pedido_direto_permitido
                ? `Permitido pela regra do clube${par.pedido_direto_limite != null ? ` até ${brl(Math.round(par.pedido_direto_limite * 100))}` : ""}, com justificativa.`
                : "A regra do clube não permite pedido sem requisição."}
            </span>
            <label>Justificativa do pedido direto<textarea rows={2} maxLength={2000} value={cab.justificativa_direto} onChange={(e) => setCab({ ...cab, justificativa_direto: e.target.value })} /></label>
            {avisoDireto && <span className="small neg">{avisoDireto}</span>}
          </div>
        )}
      </div>

      <div className="card stack">
        <h2>Itens</h2>
        {linhas.map((l, i) => {
          const x = ap.ok ? ap.a.itens[i] : null;
          return (
            <fieldset key={i} className="req-item">
              <legend>Item {i + 1}{l.origem ? ` · ${l.origem}` : ""}</legend>
              <div className="form-row">
                {l.requisicao_item_id ? (
                  <label style={{ gridColumn: "span 2" }}>Item<input value={l.descricao} readOnly /></label>
                ) : (
                  <>
                    <label>Catálogo (opcional)
                      <select value={l.item_id} onChange={(e) => {
                        const c = opcoes.catalogo.find((x) => x.id === e.target.value);
                        muda(i, { item_id: e.target.value, ...(c ? { descricao: c.descricao, unidade: c.unidade, valor: l.valor || (c.custo_referencia ? br(c.custo_referencia) : "") } : {}) });
                      }}>
                        <option value="">Sem catálogo</option>
                        {opcoes.catalogo.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.descricao}</option>)}
                      </select>
                    </label>
                    <label>Descrição<input value={l.descricao} required minLength={2} maxLength={300} onChange={(e) => muda(i, { descricao: e.target.value })} /></label>
                  </>
                )}
                <label>Quantidade<input value={l.quantidade} inputMode="decimal" required onChange={(e) => muda(i, { quantidade: e.target.value })} /></label>
                <label>Unidade<input value={l.unidade} required maxLength={10} readOnly={!!l.requisicao_item_id || !!l.item_id} onChange={(e) => muda(i, { unidade: e.target.value })} /></label>
                <label>Valor unitário (R$)<input value={l.valor} inputMode="decimal" required placeholder="0,00" onChange={(e) => muda(i, { valor: e.target.value })} /></label>
                <label>Desconto do item (R$)<input value={l.desconto} inputMode="decimal" placeholder="0,00" onChange={(e) => muda(i, { desconto: e.target.value })} /></label>
              </div>
              {l.saldo != null && <p className="small muted">Saldo autorizado na requisição para este pedido: <strong>{qbr(l.saldo)} {l.unidade}</strong>. Pode pedir menos e fazer outro pedido depois.</p>}
              <div className="stack" style={{ gap: 6 }}>
                {l.rateio.map((r, k) => (
                  <div key={k} className="toolbar">
                    <select value={r.centro_custo_id} required aria-label="Centro de custo" onChange={(e) => mudaRateio(i, k, { centro_custo_id: e.target.value })}>
                      <option value="" disabled>Centro de custo</option>
                      {opcoes.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                    {l.rateio.length > 1 && (
                      <>
                        <input value={r.percentual} inputMode="decimal" aria-label="Percentual" style={{ width: 80 }} onChange={(e) => mudaRateio(i, k, { percentual: e.target.value })} /> %
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => muda(i, { rateio: l.rateio.filter((_, j) => j !== k) })}>Tirar</button>
                      </>
                    )}
                    {x && <span className="small muted">{brl(x.rateio[k]?.valor ?? 0)}</span>}
                  </div>
                ))}
                <div className="toolbar">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => muda(i, { rateio: [...l.rateio, { centro_custo_id: "", percentual: "" }] })}>Ratear com outro centro</button>
                  {!l.requisicao_item_id && linhas.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>Remover item</button>}
                  {l.requisicao_item_id && linhas.length > 1 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>Deixar para outro pedido</button>}
                  {x && <span className="small">Item: <strong>{brl(x.total)}</strong>{x.frete || x.desconto_geral ? ` (com frete/desconto geral rateados)` : ""}</span>}
                </div>
              </div>
            </fieldset>
          );
        })}
        {!daRequisicao && <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinhas((ls) => [...ls, vazia()])}>Adicionar item</button></div>}
        <div className="form-row">
          <label>Frete (R$)<input value={cab.frete} inputMode="decimal" placeholder="0,00" onChange={(e) => setCab({ ...cab, frete: e.target.value })} /></label>
          <label>Desconto geral (R$)<input value={cab.desconto_geral} inputMode="decimal" placeholder="0,00" onChange={(e) => setCab({ ...cab, desconto_geral: e.target.value })} /></label>
        </div>
        {ap.ok ? (
          <dl className="titulo-cab">
            <div><dt>Subtotal</dt><dd>{brl(ap.a.subtotal)}</dd></div>
            <div><dt>Descontos</dt><dd>{brl(ap.a.desconto_itens + ap.a.desconto_geral)}</dd></div>
            <div><dt>Frete</dt><dd>{brl(ap.a.frete)}</dd></div>
            <div><dt>Total do pedido</dt><dd><strong>{brl(ap.a.total)}</strong></dd></div>
          </dl>
        ) : <p className="small neg">{ap.erro}</p>}
      </div>

      <div className="card stack">
        <div className="card-head">
          <h2>Cotação</h2>
          <span className="card-note">
            Meta de 3 propostas. Consulte a política de DDL antes de cotar.
          </span>
        </div>
        {cots.map((c, i) => (
          <fieldset key={i} className="req-item">
            <legend>Proposta {i + 1}</legend>
            <div className="form-row">
              <label style={{ gridColumn: "span 2" }}>Fornecedor
                <select value={c.fornecedor_id} required onChange={(e) => mudaCot(i, { fornecedor_id: e.target.value })}>
                  <option value="" disabled>Escolha</option>
                  {opcoes.cotaveis.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
              </label>
              <label>Valor total (R$)<input value={c.valor_total} inputMode="decimal" required onChange={(e) => mudaCot(i, { valor_total: e.target.value })} /></label>
              <label>Prazo (dias)<input value={c.prazo_entrega_dias} inputMode="numeric" onChange={(e) => mudaCot(i, { prazo_entrega_dias: e.target.value })} /></label>
              <label>Condição<input list="prazos" value={c.condicao_pagamento} maxLength={200} onChange={(e) => mudaCot(i, { condicao_pagamento: e.target.value })} /></label>
              <label>Validade<input type="date" value={c.validade} onChange={(e) => mudaCot(i, { validade: e.target.value })} /></label>
            </div>
            <div className="toolbar">
              <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <input type="radio" name="cot_escolhida" checked={c.escolhida} onChange={() => mudaCot(i, { escolhida: true })} /> Proposta escolhida
              </label>
              <input value={c.observacao} maxLength={1000} placeholder="Observação" aria-label="Observação da proposta" style={{ flex: 1, minWidth: 160 }} onChange={(e) => mudaCot(i, { observacao: e.target.value })} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCots((cs) => cs.filter((_, j) => j !== i))}>Remover</button>
            </div>
          </fieldset>
        ))}
        <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setCots((cs) => [...cs, { fornecedor_id: cs.length === 0 ? cab.fornecedor_id : "", valor_total: "", prazo_entrega_dias: "", condicao_pagamento: cab.condicao_pagamento, validade: "", observacao: "", escolhida: false }])}>Registrar proposta</button></div>
        {cots.length > 0 && (
          <label>Justificativa da proposta escolhida<textarea rows={2} maxLength={2000} value={cab.cotacao_justificativa} placeholder="Menor preço, prazo, qualidade, fornecedor exclusivo..."
            onChange={(e) => setCab({ ...cab, cotacao_justificativa: e.target.value })} /></label>
        )}
      </div>

      <div className="toolbar">
        <a href="/compras/politicas" target="_blank">Condições DDL para comunicar ao fornecedor</a><p>Salve a minuta antes de inserir evidências. Editar o pedido reinicia a conferência das propostas.</p>
        <button className="btn btn-ghost" name="enviar" value="0" disabled={pendente}>Salvar rascunho</button>
        <a className="btn btn-ghost" href={inicial.id ? `/compras/pedidos/${inicial.id}` : "/compras/pedidos"}>Cancelar</a>
      </div>
      <p className="small muted">O pedido aprovado é um compromisso de compra. A conta a pagar nasce no recebimento, a partir da nota fiscal.</p>
    </form>
  );
}
