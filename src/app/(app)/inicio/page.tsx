import { redirect } from "next/navigation";
import { PageHead } from "@/components/ui";
import { exigirLogin, inicioDe } from "@/server/auth";

export const metadata = { title: "Início" };

/** Para perfis que ainda não têm nenhum módulo liberado. */
export default async function Inicio() {
  const u = await exigirLogin();
  if (inicioDe(u) !== "/inicio") redirect(inicioDe(u));
  return (
    <>
      <PageHead titulo={`Olá, ${u.nome.split(" ")[0]}`} kicker="Portal de Gestão do CRAC" />
      <div className="card">
        <p>Seu acesso está ativo, mas ainda não há módulos liberados para o seu perfil.</p>
        <p className="small muted" style={{ marginTop: 6 }}>Quando a sua área estiver pronta, ela aparece aqui no menu.</p>
      </div>
    </>
  );
}
