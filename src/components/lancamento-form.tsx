"use client";
import { useActionState, useState } from "react";
import { salvarLancamentoAction } from "@/server/actions/lancamentos";
import type { Linha } from "@/server/finance/lancamentos";

type Op = { id: string; nome: string };
export function LancamentoForm({ inicial, opcoes, voltar }: {
  inicial: Partial<Linha> | null; voltar: string;
  opcoes: { categorias: (Op & { tipo: string })[]; centros: Op[]; contas: Op[] };
}) {
  const [estado, acao, pendente] = useActionState(salvarLancamentoAction, null);
  const [tipo, setTipo] = useState(inicial?.tipo ?? "despesa");
  const [situacao, setSituacao] = useState(inicial?.situacao ?? "previsto");
  const hoje = new Date().toISOString().slice(0, 10);
  return (
    <form action={acao} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={inicial?.id ?? ""} />
      <input type="hidden" name="voltar" value={voltar} />
      <div className="form-row">
        <label>Tipo
          <select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="despesa">Despesa</option><option value="receita">Receita</option>
          </select>
        </label>
        <label>Valor (R$)<input name="valor" inputMode="decimal" required defaultValue={inicial?.valor ? String(inicial.valor).replace(".", ",") : ""} placeholder="0,00" /></label>
        <label>Situação
          <select name="situacao" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
            <option value="previsto">Em aberto</option><option value="realizado">{tipo === "receita" ? "Recebido" : "Pago"}</option><option value="cancelado">Cancelado</option>
          </select>
        </label>
      </div>
      <label>Descrição<input name="descricao" required maxLength={300} defaultValue={inicial?.descricao ?? ""} /></label>
      <div className="form-row">
        <label>Competência<input type="date" name="competencia" required defaultValue={inicial?.competencia ?? hoje} /></label>
        <label>Vencimento<input type="date" name="vencimento" defaultValue={inicial?.vencimento ?? ""} /></label>
        {situacao === "realizado" && <label>Data do {tipo === "receita" ? "recebimento" : "pagamento"}<input type="date" name="pagamento" required defaultValue={inicial?.pagamento ?? hoje} /></label>}
      </div>
      <div className="form-row">
        <label>Categoria
          <select name="categoria_id" defaultValue={inicial?.categoria_id ?? ""}>
            <option value="">Sem categoria</option>
            {opcoes.categorias.filter((c) => c.tipo === tipo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label>Centro de custo
          <select name="centro_custo_id" defaultValue={inicial?.centro_custo_id ?? ""}>
            <option value="">Sem centro</option>
            {opcoes.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label>Conta
          <select name="conta_id" defaultValue={inicial?.conta_id ?? ""}>
            <option value="">Sem conta</option>
            {opcoes.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>{tipo === "receita" ? "Cliente/pagador" : "Fornecedor/favorecido"}<input name="contraparte" maxLength={200} defaultValue={inicial?.contraparte ?? ""} /></label>
        <label>Documento/NF<input name="documento" maxLength={80} defaultValue={inicial?.documento ?? ""} /></label>
      </div>
      <label>Observações<textarea name="observacoes" rows={2} maxLength={500} defaultValue={inicial?.observacoes ?? ""} /></label>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar"}</button><a className="btn btn-ghost" href={voltar}>Cancelar</a></div>
    </form>
  );
}
