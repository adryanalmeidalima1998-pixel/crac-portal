"use client";
import { useActionState, useState } from "react";
import { recebimentoAction } from "@/server/actions/estoque";
import { TIPOS_DOCUMENTO, conferirRecebimento, type TipoDocumento } from "@/lib/estoque/regras";
import { gerarParcelas, validarParcelas } from "@/lib/finance/titulos";

type ItemPed = {
  id: string; ordem: number; descricao: string; unidade: string; quantidade: number; qtd_recebida: number; saldo: number; item_id: string | null; codigo: string | null;
  unidade_estoque: string | null; controla_lote: boolean; controla_validade: boolean; requisicao: string | null;
};
type Doc = { id: string; tipo: TipoDocumento; numero: string; serie: string; chave_acesso: string | null; data_emissao: string; valor_total: number; titulo: string | null };
type Op = { id: string; nome: string };
type Cat = { id: string; codigo: string; descricao: string; unidade: string; controla_lote: boolean; controla_validade: boolean };
type Linha = { quantidade: string; local_id: string; item_id: string; fator: string; lote: string; validade: string };

const num = (s: string) => { const t = (s ?? "").trim(); if (!t) return NaN; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const z0 = (v: number) => (Number.isFinite(v) ? v : 0);

/**
 * Recebimento (material) ou aceite (serviço) no pedido. A nota pode ser nova ou uma já usada neste
 * pedido (segunda entrega da mesma nota): nesse caso o título não é gerado de novo.
 */
export function RecebimentoForm({ pedido, itens, documentos, locais, catalogo, naturezas, natureza, chave, hoje, valorPedido }: {
  pedido: { id: string; numero: string; natureza: "material" | "servico"; condicao_pagamento: string }; itens: ItemPed[]; documentos: Doc[]; locais: Op[]; catalogo: Cat[];
  naturezas: Op[]; natureza: string | null; chave: string; hoje: string; valorPedido: number;
}) {
  const [estado, acao, pendente] = useActionState(recebimentoAction, null);
  const servico = pedido.natureza === "servico";
  const [docSel, setDocSel] = useState<string>(documentos[0]?.id ?? "novo");
  const doc0 = documentos.find((d) => d.id === docSel);
  const [doc, setDoc] = useState({ tipo: (servico ? "nfse" : "nfe") as TipoDocumento, numero: "", serie: "", chave_acesso: "", data_emissao: hoje, valor_total: br2(valorPedido) });
  const [data, setData] = useState(hoje);
  const [obs, setObs] = useState("");
  const [nat, setNat] = useState(natureza ?? "");
  const [nParc, setNParc] = useState("1");
  const [primeiro, setPrimeiro] = useState("");
  const [parcelas, setParcelas] = useState<{ vencimento: string; valor: string }[] | null>(null);
  const [erroGerar, setErroGerar] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>(itens.map((i) => ({
    quantidade: i.saldo > 0 ? qbr(i.saldo) : "", local_id: locais[0]?.id ?? "", item_id: i.item_id ?? "", fator: "1", lote: "", validade: "",
  })));
  const muda = (k: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => (j === k ? { ...l, ...p } : l)));

  const novo = docSel === "novo";
  const valorDoc = novo ? z0(num(doc.valor_total)) : doc0?.valor_total ?? 0;
  const gerar = () => {
    try {
      const p = gerarParcelas(valorDoc, Math.max(1, Math.min(60, Math.floor(z0(num(nParc))) || 1)), primeiro || doc.data_emissao);
      setParcelas(p.map((x) => ({ vencimento: x.vencimento, valor: br2(x.valor) })));
      setErroGerar(null);
    } catch (e) { setParcelas(null); setErroGerar((e as Error).message); }
  };
  const parcelasNum = (parcelas ?? []).map((p) => ({ vencimento: p.vencimento, valor: z0(num(p.valor)) }));
  const erroParc = novo && parcelas ? validarParcelas(valorDoc, parcelasNum) : null;
  const erroQtd = conferirRecebimento(itens.map((i, k) => ({ rotulo: `Item ${i.ordem}`, pedida: i.quantidade, recebida: i.qtd_recebida, agora: z0(num(linhas[k].quantidade)) })));

  const json = JSON.stringify({
    pedido_id: pedido.id, data_recebimento: data, observacao: obs, natureza_id: nat || null,
    documento: novo ? { ...doc, valor_total: z0(num(doc.valor_total)) }
      : { tipo: doc0!.tipo, numero: doc0!.numero, serie: doc0!.serie, chave_acesso: doc0!.chave_acesso, data_emissao: doc0!.data_emissao, valor_total: doc0!.valor_total },
    parcelas: novo && parcelas ? parcelasNum : [],
    itens: itens.map((i, k) => {
      const l = linhas[k];
      const cat = !servico && (i.item_id || l.item_id);
      return { pedido_item_id: i.id, quantidade: z0(num(l.quantidade)), item_id: servico ? null : i.item_id ?? (l.item_id || null),
        local_id: cat ? l.local_id : null, fator_conversao: z0(num(l.fator)) || 1, lote: l.lote || null, validade: l.validade || null };
    }),
  });

  return (
    <form action={acao} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="chave_envio" value={chave} />
      <input type="hidden" name="dados_json" value={json} />

      <div className="card stack">
        <h2>Documento fiscal</h2>
        {documentos.length > 0 && (
          <label>Nota desta entrega
            <select value={docSel} onChange={(e) => setDocSel(e.target.value)}>
              {documentos.map((d) => <option key={d.id} value={d.id}>{TIPOS_DOCUMENTO[d.tipo]} {d.numero}{d.serie ? ` série ${d.serie}` : ""} · {brl(d.valor_total)}{d.titulo ? ` · título ${d.titulo}` : ""} (já usada neste pedido)</option>)}
              <option value="novo">Outra nota</option>
            </select>
          </label>
        )}
        {novo ? (
          <>
            <div className="form-row">
              <label>Tipo<select value={doc.tipo} onChange={(e) => setDoc({ ...doc, tipo: e.target.value as TipoDocumento })}>{Object.entries(TIPOS_DOCUMENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label>Número<input value={doc.numero} required maxLength={20} onChange={(e) => setDoc({ ...doc, numero: e.target.value })} /></label>
              <label>Série<input value={doc.serie} maxLength={5} onChange={(e) => setDoc({ ...doc, serie: e.target.value })} /></label>
              <label>Emissão<input type="date" value={doc.data_emissao} required max={hoje} onChange={(e) => setDoc({ ...doc, data_emissao: e.target.value })} /></label>
              <label>Valor total da nota (R$)<input value={doc.valor_total} inputMode="decimal" required onChange={(e) => { setDoc({ ...doc, valor_total: e.target.value }); setParcelas(null); }} /></label>
            </div>
            <label>Chave de acesso (opcional)<input value={doc.chave_acesso} inputMode="numeric" maxLength={54} placeholder="44 dígitos" onChange={(e) => setDoc({ ...doc, chave_acesso: e.target.value })} /></label>
            <p className="small muted">A mesma nota (fornecedor, tipo, número e série) gera um único título, mesmo que cubra várias entregas. Condição do pedido: <strong>{pedido.condicao_pagamento}</strong>.</p>
            <div className="saldo-box">
              <strong>Título a pagar desta nota</strong>
              <div className="form-row">
                <label>Natureza da despesa<select value={nat} onChange={(e) => setNat(e.target.value)} required><option value="" disabled>Escolha</option>{naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select></label>
                <label>Parcelas<input value={nParc} inputMode="numeric" onChange={(e) => setNParc(e.target.value)} /></label>
                <label>1º vencimento<input type="date" value={primeiro} onChange={(e) => setPrimeiro(e.target.value)} /></label>
                <div style={{ alignSelf: "end" }}><button type="button" className="btn btn-ghost btn-sm" onClick={gerar}>Gerar parcelas</button></div>
              </div>
              {erroGerar && <span className="small neg">{erroGerar}</span>}
              {parcelas ? (
                <div className="stack" style={{ gap: 6 }}>
                  {parcelas.map((p, k) => (
                    <div key={k} className="toolbar">
                      <span className="small" style={{ width: 24 }}>{k + 1}ª</span>
                      <input type="date" value={p.vencimento} aria-label={`Vencimento da parcela ${k + 1}`} onChange={(e) => setParcelas(parcelas.map((x, j) => (j === k ? { ...x, vencimento: e.target.value } : x)))} />
                      <input value={p.valor} inputMode="decimal" aria-label={`Valor da parcela ${k + 1}`} style={{ width: 120 }} onChange={(e) => setParcelas(parcelas.map((x, j) => (j === k ? { ...x, valor: e.target.value } : x)))} />
                    </div>
                  ))}
                  {erroParc && <span className="small neg">{erroParc}</span>}
                </div>
              ) : <span className="small muted">Sem parcelas geradas: uma parcela com vencimento 30 dias após a emissão.</span>}
            </div>
          </>
        ) : (
          <p className="small">Segunda entrega da mesma nota: {doc0?.titulo ? <>o título <strong>{doc0.titulo}</strong> já existe e não é gerado de novo.</> : "o título desta nota fica como está."}</p>
        )}
      </div>

      <div className="card stack">
        <h2>{servico ? "Aceite do serviço" : "Itens recebidos"}</h2>
        <div className="form-row">
          <label>{servico ? "Data do aceite" : "Data do recebimento"}<input type="date" value={data} max={hoje} required onChange={(e) => setData(e.target.value)} /></label>
          <label style={{ gridColumn: "span 2" }}>Observação<input value={obs} maxLength={1000} onChange={(e) => setObs(e.target.value)} placeholder={servico ? "Ex.: serviço conferido pelo coordenador" : "Ex.: 2 volumes, conferido"} /></label>
        </div>
        {itens.map((i, k) => {
          const l = linhas[k];
          const cat = i.item_id ? { unidade: i.unidade_estoque ?? i.unidade, controla_lote: i.controla_lote, controla_validade: i.controla_validade, codigo: i.codigo }
            : l.item_id ? (() => { const c = catalogo.find((x) => x.id === l.item_id); return c ? { unidade: c.unidade, controla_lote: c.controla_lote, controla_validade: c.controla_validade, codigo: c.codigo } : null; })() : null;
          const difUn = !servico && cat && cat.unidade.toLowerCase() !== i.unidade.toLowerCase();
          return (
            <fieldset key={i.id} className="req-item">
              <legend>Item {i.ordem}{i.requisicao ? ` · ${i.requisicao}` : ""}</legend>
              <div className="small"><strong>{i.codigo ? `${i.codigo} · ` : ""}{i.descricao}</strong> · pedido {qbr(i.quantidade)} {i.unidade} · recebido {qbr(i.qtd_recebida)} · <strong>falta {qbr(i.saldo)}</strong></div>
              {i.saldo > 0 ? (
                <div className="form-row">
                  <label>{servico ? "Quantidade aceita" : "Quantidade recebida"} ({i.unidade})<input value={l.quantidade} inputMode="decimal" onChange={(e) => muda(k, { quantidade: e.target.value })} /></label>
                  {!servico && !i.item_id && (
                    <label>Entrar no estoque como
                      <select value={l.item_id} onChange={(e) => muda(k, { item_id: e.target.value })}>
                        <option value="">Consumo direto (sem estoque)</option>
                        {catalogo.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.descricao}</option>)}
                      </select>
                    </label>
                  )}
                  {cat && <label>Local<select value={l.local_id} onChange={(e) => muda(k, { local_id: e.target.value })}>{locais.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>}
                  {difUn && <label>1 {i.unidade} = quantos {cat!.unidade}?<input value={l.fator} inputMode="decimal" onChange={(e) => muda(k, { fator: e.target.value })} /></label>}
                  {cat && <label>Lote{cat.controla_lote ? " *" : ""}<input value={l.lote} maxLength={40} required={cat.controla_lote && z0(num(l.quantidade)) > 0} onChange={(e) => muda(k, { lote: e.target.value })} /></label>}
                  {cat && <label>Validade{cat.controla_validade ? " *" : ""}<input type="date" value={l.validade} min={hoje} required={cat.controla_validade && z0(num(l.quantidade)) > 0} onChange={(e) => muda(k, { validade: e.target.value })} /></label>}
                </div>
              ) : <span className="badge badge-ok">Item já recebido</span>}
              {i.saldo > 0 && !servico && !cat && <p className="small muted">Sem cadastro no estoque: o recebimento fica registrado no pedido, sem movimento de estoque.</p>}
            </fieldset>
          );
        })}
        {erroQtd && <p className="small neg">{erroQtd}</p>}
      </div>

      <div className="toolbar">
        <button className="btn" disabled={pendente}>{pendente ? "Gravando..." : servico ? "Confirmar aceite" : "Confirmar recebimento"}</button>
        <a className="btn btn-ghost" href={`/compras/pedidos/${pedido.id}`}>Cancelar</a>
      </div>
      <p className="small muted">{servico ? "Serviço não movimenta estoque." : "O estoque e o recebido do pedido são atualizados na mesma gravação do título."}</p>
    </form>
  );
}
