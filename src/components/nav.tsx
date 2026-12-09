"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3, Briefcase, CalendarClock, FileSpreadsheet, FileText, FolderCog, HandCoins, History,
  Gauge, HeartPulse, LayoutDashboard, UsersRound, ListChecks, PiggyBank, Scale, Shirt, Trophy, Upload, Users, Wallet,
} from "lucide-react";

const ICONES = {
  painel: LayoutDashboard, dm: HeartPulse, elenco: UsersRound, indicadores: Gauge, fluxo: BarChart3, pagar: CalendarClock, receber: HandCoins, lancamentos: ListChecks,
  orcamento: PiggyBank, relatorios: FileText, importar: Upload, importacoes: History, cadastros: FolderCog,
  usuarios: Users, futebol: Trophy, juridico: Scale, comercial: Briefcase, socio: Wallet, loja: Shirt, planilha: FileSpreadsheet,
};
export type Icone = keyof typeof ICONES;
export type Grupo = { label: string; itens: { href: string; label: string; icone: Icone; breve?: boolean }[] };

export function Nav({ grupos }: { grupos: Grupo[] }) {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Menu principal">
      {grupos.map((g) => (
        <div key={g.label}>
          <div className="nav-label">{g.label}</div>
          {g.itens.map((i) => {
            const Ico = ICONES[i.icone];
            const ativo = i.href === "/" ? path === "/" : path === i.href || path.startsWith(i.href + "/");
            if (i.breve)
              return (
                <a key={i.href} className="soon" aria-disabled="true">
                  <Ico aria-hidden /> {i.label} <small>em breve</small>
                </a>
              );
            return (
              <Link key={i.href} href={i.href} aria-current={ativo ? "page" : undefined}>
                <Ico aria-hidden /> {i.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
