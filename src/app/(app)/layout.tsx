import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav, type Grupo } from "@/components/nav";
import { exigirLogin, inicioDe, PERFIS, podeEditar, veFinanceiro, veSaude } from "@/server/auth";
import { sairAction } from "@/server/actions/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await exigirLogin();
  if (u.trocar_senha) redirect("/trocar-senha");
  const edita = podeEditar(u);
  const fin = veFinanceiro(u);
  const saude: Grupo[] = veSaude(u)
    ? [{
        label: "Saúde e performance",
        itens: [
          { href: "/dm", label: "Departamento médico", icone: "dm" },
          { href: "/elenco", label: "Elenco", icone: "elenco" },
        ],
      }]
    : [];
  const financeiro: Grupo[] = !fin ? [] : [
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
  ];
  const grupos: Grupo[] = [
    ...financeiro,
    ...saude,
    ...(fin && edita
      ? [{
          label: "Dados",
          itens: [
            { href: "/importar", label: "Importar planilha", icone: "importar" },
            { href: "/importacoes", label: "Importações", icone: "importacoes" },
            { href: "/planilha", label: "Planilha original", icone: "cadastros" },
          ],
        } satisfies Grupo]
      : []),
    ...(u.perfil === "admin" ? [{ label: "Administração", itens: [{ href: "/usuarios", label: "Usuários", icone: "usuarios" }] } satisfies Grupo] : []),
    {
      label: "Próximos módulos",
      itens: [
        { href: "#futebol", label: "Scouting", icone: "futebol", breve: true },
        { href: "#juridico", label: "Jurídico", icone: "juridico", breve: true },
        { href: "#comercial", label: "Comercial", icone: "comercial", breve: true },
        { href: "#socio", label: "Sócio-torcedor", icone: "socio", breve: true },
      ],
    },
  ];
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
