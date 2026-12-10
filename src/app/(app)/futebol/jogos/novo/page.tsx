import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { JogoForm } from "@/components/futebol-forms";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { minhasEquipes } from "@/server/futebol/elenco";

export const metadata = { title: "Novo jogo" };
export default async function NovoJogo({ searchParams }: { searchParams: Promise<{ equipe?: string; data?: string }> }) {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "programar")) notFound();
  const sp = await searchParams;
  const eqs = await minhasEquipes(u);
  if (!eqs.length) notFound();
  const eq = eqs.find((e) => e.id === sp.equipe) ?? eqs[0];
  return (
    <>
      <PageHead titulo="Cadastrar jogo" kicker={eq.nome}><Link className="btn btn-ghost" href={`/futebol?equipe=${eq.id}`}>Agenda</Link></PageHead>
      <JogoForm chave={randomUUID()} equipes={eqs} inicial={{ id: null, equipe_id: eq.id, data: sp.data && /^\d{4}-\d{2}-\d{2}$/.test(sp.data) ? sp.data : hojeBR().iso, horario: null, adversario: "", mando: "casa", competicao: null, local: null, status: "agendado", gols_pro: null, gols_contra: null }} />
    </>
  );
}
