"use client";
import { useActionState } from "react";
import { anexarAction, decisaoAction, entregarAction, type Estado } from "@/server/actions/compras";

function Retorno({ estado }: { estado: Estado }) {
  if (estado?.erro) return <p className="alert alert-error" role="alert">{estado.erro}</p>;
  if (estado?.ok) return <p className="alert alert-success" role="status">{estado.ok}</p>;
  return null;
}

const ROTULO = { aprovar: "Aprovar", devolver: "Devolver para ajustes", recusar: "Recusar", cancelar: "Cancelar requisição", enviar: "Enviar para aprovação" } as const;
type Acao = keyof typeof ROTULO;

/** Decisão sobre a requisição. Devolver, recusar e cancelar pedem motivo; aprovar aceita observação. */
export function Decisao({ id, acao, perigo }: { id: string; acao: Acao; perigo?: boolean }) {
  const [estado, act, pendente] = useActionState(decisaoAction, null);
  const pedeMotivo = acao === "devolver" || acao === "recusar" || acao === "cancelar";
  return (
    <form action={act} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="acao" value={acao} />
      {acao !== "enviar" && (
        <label>{pedeMotivo ? "Motivo" : "Observação (opcional)"}
          <textarea name="motivo" rows={2} maxLength={1000} required={pedeMotivo} minLength={pedeMotivo ? 5 : undefined} />
        </label>
      )}
      <div className="toolbar"><button className={`btn btn-sm ${perigo ? "btn-danger" : ""}`} disabled={pendente}>{pendente ? "Gravando..." : `Confirmar: ${ROTULO[acao].toLowerCase()}`}</button></div>
    </form>
  );
}

export function Anexar({ id }: { id: string }) {
  const [estado, act, pendente] = useActionState(anexarAction, null);
  return (
    <form action={act} className="toolbar">
      <input type="hidden" name="id" value={id} />
      <input type="file" name="arquivo" required accept=".pdf,image/*,.xlsx,.docx" aria-label="Arquivo" />
      <button className="btn btn-ghost btn-sm" disabled={pendente}>{pendente ? "Enviando..." : "Anexar"}</button>
      {estado?.erro && <span className="small neg">{estado.erro}</span>}
      {estado?.ok && <span className="small pos">{estado.ok}</span>}
    </form>
  );
}

export function ConfirmarEntrega({ reservaId, chave, sugestao }: { reservaId: string; chave: string; sugestao: string }) {
  const [estado, act, pendente] = useActionState(entregarAction, null);
  if (estado?.ok) return <span className="small pos">{estado.ok}</span>;
  return (
    <form action={act} className="toolbar">
      <input type="hidden" name="reserva_id" value={reservaId} />
      <input type="hidden" name="chave_envio" value={chave} />
      <input name="recebido_por" required minLength={2} maxLength={120} defaultValue={sugestao} aria-label="Recebido por" style={{ maxWidth: 170 }} />
      <button className="btn btn-sm" disabled={pendente}>{pendente ? "Baixando..." : "Confirmar entrega"}</button>
      {estado?.erro && <span className="small neg">{estado.erro}</span>}
    </form>
  );
}
