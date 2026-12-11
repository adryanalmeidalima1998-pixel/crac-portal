import { notFound, redirect } from "next/navigation";
import { rotaInicialSaude } from "@/lib/rota-saude";
import { exigirLogin } from "@/server/auth";

export const metadata = { title: "Saúde e Performance" };

/**
 * O módulo já tinha /saude/disponibilidade e /saude/tratamentos,
 * mas links diretos para /saude caíam na página 404.
 */
export default async function Saude() {
  const usuario = await exigirLogin();
  const destino = rotaInicialSaude(usuario.perfil);
  if (!destino) notFound();
  redirect(destino);
}
