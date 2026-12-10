import { temporadaAtual } from "@/server/configuracao";
import Link from "next/link";
import { PageHead } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { ETAPAS, ORDEM_ETAPAS } from "@/lib/comercial/crm";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { funil } from "@/server/comercial/crm";

export const metadata = { title: "Funil comercial" };

/** Funil: uma coluna por etapa, com valor somado; o cartão mostra cota, valor, retorno, tarefas, contrato e contrapartidas. */
export default async function Funil({ searchParams }: { searchParams: Promise<{ temporada?: string; meus?: string; q?: string }> }) {
  const u = await exigirArea("comercial");
  const sp = await searchParams;
  const temporada = sp.temporada === "todas" ? null : Number(sp.temporada) || (await temporadaAtual());
  const cartoes = await funil(u, { temporada, responsavel: sp.meus === "1" ? "eu" : null, q: sp.q });
  const hoje = hojeBR().iso;
  return (
    <>
      <PageHead titulo="Funil comercial" kicker={temporada ? `Temporada ${temporada}` : "Todas as temporadas"}>
        {permite(u.perfil, "com.crm", "incluir") && <Link className="btn" href="/comercial/oportunidades/nova">Nova oportunidade</Link>}
        {permite(u.perfil, "com.crm", "importar") && <Link className="btn btn-ghost" href="/comercial/importar">Importar planilha</Link>}
      </PageHead>
      <form className="card toolbar no-print" style={{ marginBottom: 14, padding: 12 }}>
        <input name="q" placeholder="Patrocinador, cota ou nº" defaultValue={sp.q ?? ""} aria-label="Buscar" />
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Temporada<input name="temporada" defaultValue={sp.temporada ?? String(temporada ?? "todas")} style={{ width: 80 }} /></label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="meus" value="1" defaultChecked={sp.meus === "1"} /> Só os meus</label>
        <button className="btn btn-dark btn-sm">Filtrar</button>
        <Link className="btn btn-ghost btn-sm" href="/comercial/funil?temporada=todas">Todas as temporadas</Link>
      </form>
      <div className="funil">
        {ORDEM_ETAPAS.map((e) => {
          const cs = cartoes.filter((c) => c.etapa === e);
          return (
            <section key={e} className="funil-col">
              <header><span className={`badge ${ETAPAS[e].badge}`}>{ETAPAS[e].nome}</span><span className="small muted">{cs.length} · {moeda(cs.reduce((a, c) => a + (c.valor ?? 0), 0))}</span></header>
              {cs.map((c) => (
                <Link key={c.id} href={`/comercial/oportunidades/${c.id}`} className="funil-card">
                  <strong>{c.parceiro}</strong>
                  <span className="small muted">{c.numero}{c.cota ? ` · ${c.cota}` : ""} · {c.temporada}</span>
                  <span>{c.valor != null ? moeda(c.valor) : "sem valor"}</span>
                  {c.proximo_passo && <span className="small">{c.proximo_passo}</span>}
                  <span className="small">
                    {c.data_retorno && <span className={c.data_retorno < hoje && ETAPAS[c.etapa].aberta ? "neg" : "muted"}>retorno {data(c.data_retorno)} </span>}
                    {c.responsavel && <span className="muted">· {c.responsavel}</span>}
                  </span>
                  <span className="small muted">{c.contrato ? `contrato ${c.contrato}` : ""}{c.contrapartidas ? `${c.contrato ? " · " : ""}${c.contrapartidas} contrapartida(s)` : ""}{c.tarefas_abertas ? ` · ${c.tarefas_abertas} tarefa(s)` : ""}</span>
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
