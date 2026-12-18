"use client";
import { useActionState } from "react";
import { alterarTituloAction, baixarAction, cancelarTituloAction, estornarAction, type Estado } from "@/server/actions/titulos";

function Retorno({ estado }: { estado: Estado }) {
  if (estado?.erro) return <p className="alert alert-error" role="alert">{estado.erro}</p>;
  if (estado?.ok) return <p className="alert alert-success" role="status">{estado.ok}</p>;
  return null;
}
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Baixa de uma parcela (pagamento ou recebimento). */
export function BaixaForm({ parcelaId, saldo, chave, hoje, contas, pagar }: {
  parcelaId: string; saldo: number; chave: string; hoje: string; contas: { id: string; nome: string }[]; pagar: boolean;
}) {
  const [estado, acao, pendente] = useActionState(baixarAction, null);
  return (
    <form action={acao} className="stack parcela-baixa">
      <Retorno estado={estado} />
      <input type="hidden" name="parcela_id" value={parcelaId} />
      <input type="hidden" name="chave_envio" value={chave} />
      {pagar&&<details><summary>Pagamento de nota ou guia</summary><p>Use o comprovante anexado na <a href="/financeiro/fiscal" target="_blank">Central fiscal</a>.</p><label>Código do comprovante<input name="comprovante"/></label><label>CNPJ do favorecido no comprovante<input name="favorecido"/></label></details>}
      <div className="form-row">
        <label>Data do {pagar ? "pagamento" : "recebimento"}<input type="date" name="data_baixa" required defaultValue={hoje} /></label>
        <label>Valor (R$)<input name="valor" required inputMode="decimal" defaultValue={brl(saldo)} /></label>
        <label>Forma
          <select name="forma" defaultValue="pix">
            <option value="pix">PIX</option><option value="transferencia">Transferência</option><option value="boleto">Boleto</option>
            <option value="dinheiro">Dinheiro</option><option value="cartao">Cartão</option><option value="cheque">Cheque</option><option value="outra">Outra</option>
          </select>
        </label>
        <label>Conta
          <select name="conta_id" defaultValue="">
            <option value="">Sem conta</option>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>Juros (R$)<input name="juros" inputMode="decimal" placeholder="0,00" /></label>
        <label>Multa (R$)<input name="multa" inputMode="decimal" placeholder="0,00" /></label>
        <label>Desconto (R$)<input name="desconto" inputMode="decimal" placeholder="0,00" /></label>
        <label>Observação<input name="observacao" maxLength={500} /></label>
      </div>
      <p className="small muted">Saldo desta parcela: R$ {brl(saldo)}. Um valor menor registra pagamento parcial.</p>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Registrando..." : pagar ? "Registrar pagamento" : "Registrar recebimento"}</button></div>
    </form>
  );
}

export function EstornoForm({ baixaId }: { baixaId: string }) {
  const [estado, acao, pendente] = useActionState(estornarAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="baixa_id" value={baixaId} />
      <label>Motivo do estorno<input name="motivo" required minLength={5} maxLength={500} placeholder="Ex.: pagamento lançado em duplicidade" /></label>
      <div className="toolbar"><button className="btn btn-danger btn-sm" disabled={pendente}>{pendente ? "Estornando..." : "Confirmar estorno"}</button></div>
    </form>
  );
}

export function CancelarForm({ tituloId }: { tituloId: string }) {
  const [estado, acao, pendente] = useActionState(cancelarTituloAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="titulo_id" value={tituloId} />
      <label>Motivo do cancelamento<input name="motivo" required minLength={5} maxLength={500} /></label>
      <p className="small muted">O título continua no histórico, marcado como cancelado. Só é possível cancelar sem baixas ativas.</p>
      <div className="toolbar"><button className="btn btn-danger btn-sm" disabled={pendente}>{pendente ? "Cancelando..." : "Confirmar cancelamento"}</button></div>
    </form>
  );
}

type Op = { id: string; nome: string };
export function AlterarForm({ t, naturezas, centros }: {
  t: { id: string; descricao: string; documento: string | null; natureza_id: string; centro_custo_id: string; competencia: string; temporada: string | null; observacoes: string | null };
  naturezas: Op[]; centros: Op[];
}) {
  const [estado, acao, pendente] = useActionState(alterarTituloAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={t.id} />
      <label>Descrição<input name="descricao" required maxLength={300} defaultValue={t.descricao} /></label>
      <div className="form-row">
        <label>Natureza<select name="natureza_id" defaultValue={t.natureza_id}>{naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select></label>
        <label>Centro de custo<select name="centro_custo_id" defaultValue={t.centro_custo_id}>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label>Documento / NF<input name="documento" maxLength={80} defaultValue={t.documento ?? ""} /></label>
      </div>
      <div className="form-row">
        <label>Competência<input type="month" name="competencia" required defaultValue={t.competencia.slice(0, 7)} /></label>
        <label>Temporada<input name="temporada" maxLength={4} pattern="\d{4}" defaultValue={t.temporada ?? ""} /></label>
      </div>
      <label>Observações<textarea name="observacoes" rows={2} maxLength={2000} defaultValue={t.observacoes ?? ""} /></label>
      <p className="small muted">Valor e parcelas não mudam depois do lançamento: para corrigir, cancele e lance de novo.</p>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : "Salvar alterações"}</button></div>
    </form>
  );
}
