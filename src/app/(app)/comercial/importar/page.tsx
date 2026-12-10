import { temporadaAtual } from "@/server/configuracao";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { ImportadorComercial } from "@/components/importador-comercial";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";

export const metadata = { title: "Planilha comercial" };

export default async function Importar() {
  const u = await exigirArea("comercial");
  if (!permite(u.perfil, "com.crm", "importar")) notFound();
  return (
    <>
      <PageHead titulo="Planilha comercial" kicker="Importa ou atualiza oportunidades a partir do Excel ou CSV">
        <Link className="btn btn-ghost" href="/comercial/importacoes">Lotes importados</Link>
      </PageHead>
      <ImportadorComercial chave={randomUUID()} temporadaPadrao={await temporadaAtual()} />
    </>
  );
}
