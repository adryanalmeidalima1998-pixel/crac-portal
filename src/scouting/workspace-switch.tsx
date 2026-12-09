"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, Radar } from "lucide-react";
import { NavLink } from "@/scouting/ds/nav-link";
import { menu } from "./base-radar/menu";
import "./workspace-switch.css";

type MenuGroup = { label: string; items: { href: string; label: string }[] };

const radarGroups: MenuGroup[] = [
  { label: "Explorar", items: (["competicoes", "atletas", "clubes", "partidas", "mapa-clubes"] as const).map(radarLink) },
  { label: "Monitoramento", items: (["radar", "alertas", "movimentacoes", "observacao"] as const).map(radarLink) },
  { label: "Análise", items: (["rankings", "comparador", "watchlist"] as const).map(radarLink) },
];

function radarLink(key: keyof typeof menu) {
  return { href: "/scouting/base-radar/" + key, label: menu[key] };
}

export function RoyalScoutingNavigation({ professional }: { professional: MenuGroup[] }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const list = nav.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (list && active && list.scrollWidth > list.clientWidth) {
      list.scrollLeft += active.getBoundingClientRect().left - list.getBoundingClientRect().left - 8;
    }
  }, [pathname]);
  const isRadar = pathname === "/scouting/base-radar" || pathname.startsWith("/scouting/base-radar/");
  const groups = isRadar ? radarGroups : professional;

  return (
    <>
      <nav className="royal-workspaces" aria-label="Ambientes de scouting">
        <Link href="/scouting" aria-current={isRadar ? undefined : "location"}>
          <BriefcaseBusiness size={15} aria-hidden="true" /> Profissional
        </Link>
        <Link href="/scouting/base-radar/competicoes" aria-current={isRadar ? "location" : undefined}>
          <Radar size={15} aria-hidden="true" /> Base Radar
        </Link>
      </nav>
      <nav key={isRadar ? "radar" : "professional"} ref={nav} className="nav royal-workspace-nav" aria-label={isRadar ? "Páginas do Base Radar" : "Páginas do profissional"}>
        {groups.map(group => (
          <div key={group.label} className="royal-nav-group">
            {group.label && <div className="nav-label">{group.label}</div>}
            {group.items.map(item => <NavLink key={item.href} href={item.href}>{item.label}</NavLink>)}
          </div>
        ))}
      </nav>
    </>
  );
}
