// Ícones das telas e módulos (servem a componentes de servidor e de cliente).
import {
  BarChart3, Briefcase, Building2, CalendarClock, CalendarDays, FileSpreadsheet, FileText, FolderCog, HandCoins, History,
  Gauge, HeartPulse, LayoutDashboard, UsersRound, ListChecks, PiggyBank, Scale, Upload, Users, Apple, Boxes, ShoppingCart,
  Radar, Globe, Award, Search, Sprout, FlaskConical, TrendingUp, GitCompareArrows, Map, ListOrdered, Shield, BriefcaseBusiness, FileCheck2,
  Telescope, Eye, Swords, Handshake, Landmark, Tags, Network, ClipboardList, Home, IdCard, Activity, Smile, LineChart,
} from "lucide-react";
import type { IconeTela } from "@/lib/modulos";

export const ICONES: Record<IconeTela, typeof Home> = {
  painel: LayoutDashboard, indicadores: Gauge, relatorios: FileText, pagar: CalendarClock, receber: HandCoins, parceiros: Handshake,
  fluxo: BarChart3, lancamentos: ListChecks, orcamento: PiggyBank, planilha: FileSpreadsheet, importar: Upload, importacoes: History,
  cadastros: FolderCog, usuarios: Users, entidades: Landmark, centros: Network, naturezas: Tags, pendencias: ClipboardList,
  elenco: UsersRound, dm: HeartPulse, nutricao: Apple, agenda: CalendarDays, central: Telescope, ligas: Globe, ranking: Award, busca: Search,
  jovens: Sprout, datalab: FlaskConical, evolucao: TrendingUp, comparar: GitCompareArrows, jogos: Swords, mapa: Map, radar: Radar,
  listas: ListOrdered, shadow: Shield, carteira: BriefcaseBusiness, pareceres: FileCheck2, monitoramento: Eye, compras: ShoppingCart,
  estoque: Boxes, juridico: Scale, comercial: Briefcase, patrimonio: Building2, rh: IdCard, obras: Home,
  gps: Activity, bemestar: Smile, grafico: LineChart,
};

