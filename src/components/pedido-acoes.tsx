"use client";
import { useActionState } from "react";
import { decisaoPedidoAction, envioPedidoAction } from "@/server/actions/pedidos";

const ROTULO = { aprovar: "Aprovar", devolver: "Devolver para ajustes", recusar: "Recusar", cancelar: "Cancelar pedido", enviar_aprovacao: "Enviar para aprovação" } as const;
type Acao = keyof typeof ROTULO;

/** Decisão sobre o pedido. A chave do formulário impede que a mesma confirmação, reenviada, grave duas vezes. */
export function DecisaoPedido({ id, acao, chave, perigo }: { id: string; acao: Acao; chave: string; perigo?: boolean }) {
  const [estado, act, pendente] = useActionState(decisaoPedidoAction, null);
  const pedeMotivo = acao === "devolver" || acao === "recusar" || acao === "cancelar";
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="acao" value={acao} />
      <input type="hidden" name="chave" value={chave} />
      {acao !== "enviar_aprovacao" && (
        <label>{pedeMotivo ? "Motivo" : "Observação (opcional)"}
          <textarea name="motivo" rows={2} maxLength={1000} required={pedeMotivo} minLength={pedeMotivo ? 5 : undefined} />
        </label>
      )}
      <div className="toolbar"><button className={`btn btn-sm ${perigo ? "btn-danger" : ""}`} disabled={pendente}>{pendente ? "Gravando..." : `Confirmar: ${ROTULO[acao].toLowerCase()}`}</button></div>
    </form>
  );
}

export function EnvioPedido({ id, chave, sugestao }: { id: string; chave: string; sugestao: string | null }) {
  const [estado, act, pendente] = useActionState(envioPedidoAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="chave" value={chave} />
      <div className="form-row">
        <label>Meio<select name="meio" defaultValue="email"><option value="email">E-mail</option><option value="whatsapp">WhatsApp</option><option value="portal">Portal do fornecedor</option><option value="impresso">Impresso / em mãos</option><option value="outro">Outro</option></select></label>
        <label>Para<input name="destinatario" maxLength={200} defaultValue={sugestao ?? ""} placeholder="E-mail, telefone ou contato" /></label>
      </div>
      <label>Observação<input name="observacao" maxLength={500} /></label>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Gravando..." : "Confirmar envio"}</button></div>
      <p className="small muted">O portal registra o envio. Mande o PDF pelo meio escolhido.</p>
    </form>
  );
}
