import { Importador } from "@/components/importador";
import { PageHead } from "@/components/ui";
import { exigirUsuario } from "@/server/auth";

export const metadata = { title: "Importar planilha" };

export default async function ImportarPage() {
  await exigirUsuario("editar");
  return (
    <>
      <PageHead titulo="Importar planilha" kicker="Leve as planilhas do financeiro para o portal" />
      <Importador />
      <p className="small muted" style={{ marginTop: 14 }}>
        Nada é gravado antes da conferência. Cada importação fica no histórico e pode ser desfeita inteira, sem afetar o resto.
        Categorias, centros de custo e contas que ainda não existem são criados pelo nome que vier na planilha.
      </p>
    </>
  );
}
