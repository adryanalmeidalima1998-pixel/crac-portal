import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { permite } from "@/lib/permissoes";
import { addDias, focoDe } from "@/lib/futebol/microciclo";
import { exigirArea } from "@/server/auth";
import { agenda } from "@/server/futebol/programacao";

export const metadata = { title: "Treinos e jogos" };
const DIA = /^\d{4}-\d{2}-\d{2}$/;

export default async function Treinos({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string; equipe?: string }> }) {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "ver")) notFound();
  const sp = await searchParams;
  const h = hojeBR().iso;
  const de = sp.de && DIA.test(sp.de) ? sp.de : addDias(h, -14);
  const ate = sp.ate && DIA.test(sp.ate) ? sp.ate : addDias(h, 21);
  const a = await agenda(u, { de, ate, equipe: sp.equipe || null });
  const itens = [...a.sessoes.map((s) => ({ k: `s${s.id}`, data: s.data, hora: s.horario, equipe: s.equipe, tipo: "Treino", href: `/futebol/sessoes/${s.id}`,
    desc: `${s.tipo === "goleiros" ? "Goleiros" : "Campo"}${focoDe(s.tipo, s.valencia) ? ` · ${focoDe(s.tipo, s.valencia)!.label}` : ""}${s.objetivo ? ` · ${s.objetivo}` : ""}`, extra: `${s.blocos.length} exerc., ${s.minutos} min`, status: s.status })),
    ...a.jogos.map((j) => ({ k: `j${j.id}`, data: j.data, hora: j.horario, equipe: j.equipe, tipo: "Jogo", href: `/futebol/jogos/${j.id}`, desc: `${j.mando === "fora" ? "@" : "x"} ${j.adversario}${j.competicao ? ` · ${j.competicao}` : ""}`,
      extra: j.gols_pro != null ? `${j.gols_pro} x ${j.gols_contra}` : "", status: j.status }))].sort((x, y) => (x.data + (x.hora ?? "")).localeCompare(y.data + (y.hora ?? "")));
  return (
    <>
      <PageHead titulo="Treinos e jogos" kicker={`${data(de)} a ${data(ate)}`}>
        {permite(u.perfil, "fut.futebol", "programar") && <Link className="btn" href="/futebol/sessoes/nova">Nova sessão</Link>}
        {permite(u.perfil, "fut.futebol", "programar") && <Link className="btn btn-ghost" href="/futebol/jogos/novo">Novo jogo</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <select name="equipe" defaultValue={sp.equipe ?? ""} aria-label="Equipe"><option value="">Minhas equipes</option>{a.equipes.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>De<input type="date" name="de" defaultValue={de} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>até<input type="date" name="ate" defaultValue={ate} /></label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
      </form>
      {itens.length === 0 ? <Vazio titulo="Nada programado no período" /> : (
        <div className="card table-wrap"><Acervo><table>
          <thead><tr><th>Data</th><th>Equipe</th><th>Tipo</th><th>Descrição</th><th /><th>Situação</th></tr></thead>
          <tbody>{itens.map((x) => (
            <tr key={x.k}><td>{data(x.data)}{x.hora ? <div className="small muted">{x.hora}</div> : null}</td><td>{x.equipe}</td><td><span className={`badge ${x.tipo === "Jogo" ? "badge-info" : "badge-muted"}`}>{x.tipo}</span></td>
              <td><Link href={x.href}>{x.desc}</Link></td><td className="small">{x.extra}</td><td className="small">{x.status}</td></tr>
          ))}</tbody>
        </table></Acervo></div>
      )}
    </>
  );
}
