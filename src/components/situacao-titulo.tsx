import type { SituacaoTitulo as S, TipoTitulo } from "@/lib/finance/titulos";

/** Etiqueta da situação do título ou da parcela. */
export function SituacaoTitulo({ situacao, vencida, tipo }: { situacao: S; vencida?: boolean; tipo: TipoTitulo }) {
  const atraso = vencida && situacao !== "vencido" ? <span className="badge badge-alerta" style={{ marginLeft: 4 }}>Vencido</span> : null;
  switch (situacao) {
    case "quitado": return <span className="badge badge-ok">{tipo === "pagar" ? "Quitado" : "Recebido"}</span>;
    case "parcial": return <><span className="badge badge-atencao">{tipo === "pagar" ? "Pago parcialmente" : "Recebido parcialmente"}</span>{atraso}</>;
    case "vencido": return <span className="badge badge-alerta">Vencido</span>;
    case "cancelado": return <span className="badge badge-muted">Cancelado</span>;
    default: return <span className="badge badge-info">Em aberto</span>;
  }
}
