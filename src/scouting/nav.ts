export const SCOUT_NAV: { label: string; items: { href: string; label: string }[] }[] = [
  { label: "", items: [{ href: "/scouting", label: "Central de scouting" }] },
  {
    label: "Base de dados",
    items: [
      { href: "/scouting/ligas", label: "Ligas e rankings" },
      { href: "/scouting/ranking-perfis", label: "Ranking por perfil" },
      { href: "/scouting/busca", label: "Busca avançada" },
      { href: "/scouting/jovens", label: "Jovens Sub-20" },
      { href: "/scouting/data-lab", label: "Data Lab" },
      { href: "/scouting/evolucao", label: "Evolução por temporada" },
      { href: "/scouting/comparar", label: "Comparar atletas" },
    ],
  },
  { label: "Machine Learning", items: [{ href: "/scouting/mapa", label: "Mapa de perfis" }] },
  {
    label: "Minha área",
    items: [
      { href: "/scouting/listas-preferenciais", label: "Listas preferenciais" },
      { href: "/scouting/times-shadow", label: "Times Shadow" },
      { href: "/scouting/carteira", label: "Carteira e alvos" },
      { href: "/scouting/pareceres", label: "Pareceres" },
    ],
  },
];
