import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";
import { hrefFichaAtleta, idAtletaValido } from "@/lib/futebol/ficha-atleta";

export function AtletaLink({ id, children, className, onClick }: {
  id: number | null | undefined;
  children: ReactNode;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}) {
  if (!idAtletaValido(id)) return <span className={className}>{children}</span>;
  return <Link className={["atleta-link", className].filter(Boolean).join(" ")} href={hrefFichaAtleta(id)} prefetch={false} onClick={onClick}>{children}</Link>;
}
