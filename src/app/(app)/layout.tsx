import { redirect } from "next/navigation";
import { Casca } from "@/components/nav";
import { modulosDo } from "@/lib/modulos";
import { exigirLogin, PERFIS } from "@/server/auth";
import { sairAction } from "@/server/actions/auth";
import { contarPendencias } from "@/server/pendencias";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await exigirLogin();
  if (u.trocar_senha) redirect("/trocar-senha");
  // Só os módulos e telas que o perfil acessa (como num ERP): o resto não aparece.
  const modulos = modulosDo(u.perfil);
  const pendencias = await contarPendencias(u);
  return (
    <Casca modulos={modulos} usuario={{ nome: u.nome, perfil: PERFIS[u.perfil] }} pendencias={pendencias} sair={sairAction}>
      {children}
    </Casca>
  );
}
