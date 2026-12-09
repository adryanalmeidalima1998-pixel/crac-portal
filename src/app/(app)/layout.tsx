import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav, type Grupo } from "@/components/nav";
import { exigirLogin, inicioDe, PERFIS, pode, podeEditar } from "@/server/auth";
import { sairAction } from "@/server/actions/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await exigirLogin();
  if (u.trocar_senha) redirect("/trocar-senha");
  // Menu montado só com o que o perfil acessa: o resto não aparece (como num ERP).
  const fin = pode(u, "financeiro");
  const grupos: Grupo[] = [];
  if (fin)
    grupos.push(
      {
        label: "Gestão financeira",
        itens: [
          { href: "/", label: "Painel", icone: "painel" },
          { href: "/indicadores", label: "Indicadores", icone: "indicadores" },
          { href: "/folha", label: "Folha e custos", icone: "planilha" },
          { href: "/planejamento", label: "Planejamento", icone: "orcamento" },
          { href: "/relatorios", label: "Relatórios", icone: "relatorios" },
        ],
      },
      {
        label: "Contas",
        itens: [
          { href: "/contas-a-pagar", label: "Contas a pagar", icone: "pagar" },
          { href: "/contas-a-receber", label: "Contas a receber", icone: "receber" },
          { href: "/lancamentos", label: "Lançamentos", icone: "lancamentos" },
          { href: "/fluxo-de-caixa", label: "Fluxo de caixa", icone: "fluxo" },
        ],
      },
    );
  const futebol: Grupo["itens"] = [
    ...(pode(u, "dm") ? [{ href: "/dm", label: "Departamento médico", icone: "dm" as const }] : []),
    ...(pode(u, "elenco") ? [{ href: "/elenco", label: "Elenco", icone: "elenco" as const }] : []),
  ];
  if (futebol.length) grupos.push({ label: "Futebol", itens: futebol });
  if (pode(u, "scouting")) {
    grupos.push(
      {
        label: "Scouting",
        itens: [
          { href: "/scouting", label: "Central de scouting", icone: "central", exato: true },
          { href: "/scouting/ligas", label: "Ligas e rankings", icone: "ligas" },
          { href: "/scouting/ranking-perfis", label: "Ranking por perfil", icone: "ranking" },
          { href: "/scouting/busca", label: "Busca avançada", icone: "busca" },
          { href: "/scouting/jovens", label: "Jovens Sub-20", icone: "jovens" },
          { href: "/scouting/data-lab", label: "Data Lab", icone: "datalab" },
          { href: "/scouting/evolucao", label: "Evolução", icone: "evolucao" },
          { href: "/scouting/comparar", label: "Comparar atletas", icone: "comparar" },
          { href: "/scouting/comparacao", label: "Comparação por jogos", icone: "jogos" },
          { href: "/scouting/mapa", label: "Mapa de perfis (ML)", icone: "mapa" },
          { href: "/scouting/base-radar", label: "Base Radar", icone: "radar" },
        ],
      },
      {
        label: "Minha área de scouting",
        itens: [
          { href: "/scouting/listas-preferenciais", label: "Listas preferenciais", icone: "listas" },
          { href: "/scouting/times-shadow", label: "Times Shadow", icone: "shadow" },
          { href: "/scouting/carteira", label: "Carteira e alvos", icone: "carteira" },
          { href: "/scouting/pareceres", label: "Pareceres", icone: "pareceres" },
          { href: "/scouting/relatorios", label: "Relatórios de jogadores", icone: "relatorios" },
          { href: "/scouting/monitoramento", label: "Monitoramento", icone: "monitoramento" },
          ...(u.perfil === "admin" || u.perfil === "presidencia"
            ? [{ href: "/scouting/importacoes", label: "Importar base Wyscout", icone: "importar" as const }]
            : []),
        ],
      },
    );
  }
  if (podeEditar(u))
    grupos.push({
      label: "Dados",
      itens: [
        { href: "/importar", label: "Importar planilha", icone: "importar" },
        { href: "/importacoes", label: "Importações", icone: "importacoes" },
        { href: "/planilha", label: "Planilha original", icone: "cadastros" },
      ],
    });
  if (pode(u, "usuarios", "editar")) {
    grupos.push({ label: "Administração", itens: [{ href: "/usuarios", label: "Usuários", icone: "usuarios" }] });
    // Só o administrador vê o que ainda está em construção.
    grupos.push({
      label: "Próximos módulos",
      itens: [
        { href: "#juridico", label: "Jurídico", icone: "juridico", breve: true },
        { href: "#comercial", label: "Comercial", icone: "comercial", breve: true },
        { href: "#socio", label: "Sócio-torcedor", icone: "socio", breve: true },
      ],
    });
  }
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href={inicioDe(u)} className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/crac-escudo-256.png" alt="" />
          <div>
            <div className="brand-name">CRAC</div>
            <div className="brand-sub">Clube Recreativo e Atlético Catalano</div>
            <span className="brand-tag">Portal de gestão</span>
          </div>
        </Link>
        <Nav grupos={grupos} />
        <div className="sidebar-foot">
          <strong>{u.nome}</strong>
          <span>{PERFIS[u.perfil]}</span>
          <div className="toolbar">
            <Link href="/trocar-senha" className="btn btn-ghost btn-sm">Senha</Link>
            <form action={sairAction}><button className="btn btn-ghost btn-sm">Sair</button></form>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
