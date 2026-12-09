import { data } from "@/lib/format";

export function Situacao({ l }: { l: { situacao: string; atrasado: boolean; tipo: string; pagamento: string | null } }) {
  if (l.situacao === "cancelado") return <span className="badge badge-muted">Cancelado</span>;
  if (l.situacao === "realizado") return <span className="badge badge-ok">{l.tipo === "receita" ? "Recebido" : "Pago"} {data(l.pagamento)}</span>;
  return l.atrasado ? <span className="badge badge-alerta">Em atraso</span> : <span className="badge badge-atencao">Em aberto</span>;
}
