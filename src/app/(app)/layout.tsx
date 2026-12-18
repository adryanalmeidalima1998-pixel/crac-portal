import { redirect } from "next/navigation";
import { AssistenteGlobal } from "@/components/assistente-crac";
import { sugestoesPerfil } from "@/lib/assistente/roteamento";
import { Casca } from "@/components/nav";
import { modulosDo } from "@/lib/modulos";
import { exigirLogin, PERFIS } from "@/server/auth";
import { contarPendencias } from "@/server/pendencias";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const u = await exigirLogin();
  if (u.trocar_senha) redirect("/trocar-senha");
  // Só os módulos e telas que o perfil acessa (como num ERP): o resto não aparece.
  const modulos = modulosDo(u.perfil);
  const pendencias = u.perfil==="fisioterapia"?0:await contarPendencias(u);
  return (
    <Casca
      assistente={u.perfil==="fisioterapia"?null:<AssistenteGlobal sugestoes={sugestoesPerfil(u.perfil)} />}
      elencoDireto={u.perfil === "presidencia"}
      modulos={modulos}
      usuario={{ nome: u.nome, perfil: PERFIS[u.perfil] }}
      pendencias={pendencias}
    >
      {children}
    </Casca>
  );
}
