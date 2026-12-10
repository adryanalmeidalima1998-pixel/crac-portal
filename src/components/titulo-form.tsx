"use client";
import { useActionState, useMemo, useState } from "react";
import { criarTituloAction } from "@/server/actions/titulos";
import { gerarParcelas, validarParcelas } from "@/lib/finance/titulos";

type Op = { id: string; nome: string };
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lerValor = (s: string) => {
  const t = s.trim();
  if (!t) return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};

/** Inclusão de conta a pagar ou a receber, com geração e conferência das parcelas. */
export function TituloForm({ tipo, chave, hoje, opcoes, entidadePadrao }: {
  tipo: "pagar" | "receber"; chave: string; hoje: string; entidadePadrao: string;
  opcoes: { entidades: (Op & { curto: string })[]; parceiros: Op[]; naturezas: Op[]; centros: Op[] };
}) {
  const [estado, acao, pendente] = useActionState(criarTituloAction, null);
  const [valor, setValor] = useState("");
  const [qtd, setQtd] = useState(1);
  const [primeiro, setPrimeiro] = useState(hoje);
  const [parcelas, setParcelas] = useState<{ vencimento: string; valor: string }[] | null>(null);
  const total = lerValor(valor);

  // Parcelas geradas a partir do total; ao editar à mão, passam a valer as editadas.
  const geradas = useMemo(() => {
    try { return Number.isFinite(total) && total > 0 ? gerarParcelas(total, qtd, primeiro) : []; } catch { return []; }
  }, [total, qtd, primeiro]);
  const lista = parcelas ?? geradas.map((p) => ({ vencimento: p.vencimento, valor: brl(p.valor) }));
  const conferencia = lista.length && Number.isFinite(total) ? validarParcelas(total, lista.map((p) => ({ vencimento: p.vencimento, valor: lerValor(p.valor) }))) : null;
  const pagar = tipo === "pagar";

  return (
    <form action={acao} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="chave_envio" value={chave} />
      <input type="hidden" name="origem_tipo" value="manual" />
      <div className="card stack">
        <h2>Identificação</h2>
        <div className="form-row">
          <label>Entidade
            <select name="entidade_id" required defaultValue={entidadePadrao}>
              {opcoes.entidades.map((e) => <option key={e.id} value={e.id}>{e.curto} · {e.nome}</option>)}
            </select>
          </label>
          <label>{pagar ? "Fornecedor / favorecido" : "Cliente / pagador"}
            <select name="parceiro_id" required defaultValue="">
              <option value="" disabled>Escolha o parceiro</option>
              {opcoes.parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
        </div>
        <p className="small muted">Parceiro não está na lista? <a href={`/financeiro/parceiros/novo?voltar=${encodeURIComponent(`/financeiro/titulos/novo?tipo=${tipo}`)}`}>Cadastrar parceiro</a></p>
        <label>Descrição<input name="descricao" required minLength={2} maxLength={300} placeholder={pagar ? "Ex.: Material esportivo para o elenco profissional" : "Ex.: Cota máster de patrocínio"} /></label>
        <div className="form-row">
          <label>Natureza financeira
            <select name="natureza_id" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {opcoes.naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </select>
          </label>
          <label>Centro de custo
            <select name="centro_custo_id" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {opcoes.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <label>Documento / NF<input name="documento" maxLength={80} placeholder="Opcional" /></label>
        </div>
        <div className="form-row">
          <label>Competência (mês)<input type="month" name="competencia" required defaultValue={hoje.slice(0, 7)} /></label>
          <label>Temporada (esportiva)<input name="temporada" inputMode="numeric" pattern="\d{4}" maxLength={4} placeholder="Ex.: 2027 (opcional)" /></label>
        </div>
      </div>

      <div className="card stack">
        <h2>Valor e parcelas</h2>
        <div className="form-row">
          <label>Valor total (R$)<input name="valor_total" required inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => { setValor(e.target.value); setParcelas(null); }} /></label>
          <label>Parcelas<input type="number" min={1} max={360} value={qtd} onChange={(e) => { setQtd(Math.max(1, Math.min(360, Number(e.target.value) || 1))); setParcelas(null); }} /></label>
          <label>1º vencimento<input type="date" value={primeiro} onChange={(e) => { setPrimeiro(e.target.value); setParcelas(null); }} required /></label>
        </div>
        <input type="hidden" name="parcelas_qtd" value={lista.length} />
        {lista.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Parcela</th><th>Vencimento</th><th className="num">Valor (R$)</th></tr></thead>
              <tbody>
                {lista.map((p, i) => (
                  <tr key={i}>
                    <td>{i + 1}/{lista.length}</td>
                    <td><input type="date" name={`parcela_${i}_vencimento`} value={p.vencimento} required aria-label={`Vencimento da parcela ${i + 1}`}
                      onChange={(e) => setParcelas(lista.map((x, j) => (j === i ? { ...x, vencimento: e.target.value } : x)))} /></td>
                    <td className="num"><input name={`parcela_${i}_valor`} value={p.valor} inputMode="decimal" required aria-label={`Valor da parcela ${i + 1}`} style={{ textAlign: "right", maxWidth: 150 }}
                      onChange={(e) => setParcelas(lista.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {conferencia && <p className="alert alert-error" role="alert">{conferencia}</p>}
        {parcelas && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setParcelas(null)}>Refazer parcelas iguais</button>}
      </div>

      <div className="card stack">
        <h2>Origem e observações</h2>
        <div className="form-row">
          <label>Referência de origem<input name="origem_descricao" maxLength={200} placeholder="Ex.: orçamento aprovado em reunião, nº da proposta" /></label>
        </div>
        <label>Observações<textarea name="observacoes" rows={2} maxLength={2000} /></label>
      </div>

      <div className="toolbar">
        <button className="btn" disabled={pendente || !!conferencia || !lista.length}>{pendente ? "Salvando..." : pagar ? "Lançar conta a pagar" : "Lançar conta a receber"}</button>
        <a className="btn btn-ghost" href={pagar ? "/financeiro/contas-a-pagar" : "/financeiro/contas-a-receber"}>Cancelar</a>
      </div>
    </form>
  );
}
