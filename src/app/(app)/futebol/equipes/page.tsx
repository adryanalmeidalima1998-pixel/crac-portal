import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao } from "@/components/futebol-forms";
import { permite } from "@/lib/permissoes";
import { FUNCOES } from "@/lib/futebol/regras";
import { exigirArea, PERFIS } from "@/server/auth";
import { query } from "@/server/db";
import { comissoes, elenco, minhasEquipes } from "@/server/futebol/elenco";

export const metadata = { title: "Equipes e comissão" };
export default async function Equipes({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("elenco");
  if (!permite(u.perfil, "fut.futebol", "cadastrar")) notFound();
  const [eqs, com, usuarios] = await Promise.all([minhasEquipes(u), comissoes(u),
    query<{ id: string; nome: string; perfil: keyof typeof PERFIS }>("SELECT id, nome, perfil FROM usuarios WHERE ativo AND perfil IN ('comissao','executivo') ORDER BY nome")]);
  const total = new Map((await elenco(u, eqs.map((e) => e.id))).reduce((m, a) => m.set(a.equipe_id, (m.get(a.equipe_id) ?? 0) + 1), new Map<string, number>()));
  return (
    <>
      <PageHead titulo="Equipes e comissão técnica" kicker="Quem é da comissão de uma equipe vê só o elenco, a agenda e os treinos dela" />
      {(await searchParams).ok && <p className="alert alert-success" style={{ marginBottom: 14 }}>Comissão atualizada.</p>}
      <div className="grid grid-2">
        {eqs.map((e) => (
          <div key={e.id} className="card stack">
            <div className="card-head"><h2>{e.nome}</h2><span className="card-note">{e.tipo === "base" ? `base${e.idade_maxima ? `, até ${e.idade_maxima} anos` : ""}` : "profissional"} · {total.get(e.id) ?? 0} atleta(s)</span></div>
            <table><tbody>{com.filter((c) => c.equipe_id === e.id).map((c) => (
              <tr key={c.usuario_id}><td>{c.nome}<div className="small muted">{PERFIS[c.perfil as keyof typeof PERFIS] ?? c.perfil}</div></td><td>{FUNCOES[c.funcao]}</td>
                <td><FormAcao campos={{ acao: "comissao_remover", equipe_id: e.id, usuario_id: c.usuario_id }} inline rotulo="Tirar" /></td></tr>
            ))}</tbody></table>
            <FormAcao campos={{ acao: "comissao", equipe_id: e.id }} inline rotulo="Incluir">
              <select name="usuario_id" required defaultValue="" aria-label="Usuário"><option value="" disabled>Usuário</option>{usuarios.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
              <select name="funcao" aria-label="Função">{Object.entries(FUNCOES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </FormAcao>
          </div>
        ))}
      </div>
    </>
  );
}
