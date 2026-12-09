"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { menu } from "./menu";

const GRUPOS: { label: string; itens: (keyof typeof menu)[] }[] = [
  { label: "Explorar", itens: ["competicoes", "atletas", "clubes", "partidas", "mapa-clubes"] },
  { label: "Monitoramento", itens: ["radar", "alertas", "movimentacoes", "observacao"] },
  { label: "Análise", itens: ["rankings", "comparador", "watchlist"] },
];

/** Navegação interna do Base Radar (categorias de base). */
export function BaseRadarTabs() {
  const path = usePathname();
  return (
    <nav className="br-tabs no-print" aria-label="Páginas do Base Radar">
      {GRUPOS.map((g) => (
        <div key={g.label} className="br-tabs-group">
          <span>{g.label}</span>
          {g.itens.map((k) => {
            const href = "/scouting/base-radar/" + k;
            const ativo = path === href || path.startsWith(href + "/");
            return <Link key={k} href={href} aria-current={ativo ? "page" : undefined}>{menu[k]}</Link>;
          })}
        </div>
      ))}
    </nav>
  );
}
