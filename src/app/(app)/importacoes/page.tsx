import { Acervo } from "@/components/acervo";
import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import Link from "next/link";
import { PageHead, Vazio } from "@/components/ui";
import { exigirUsuario } from "@/server/auth";
import { desfazerAction } from "@/server/actions/importar";
import { query } from "@/server/db";
import { ConfirmButton } from "@/components/confirm-button";

export const metadata = { title: "Importações" };

export default async function Importacoes() {
  if(!await podeLegado(await exigirUsuario("editar")))redirecionarLegado("/financeiro/executivo");
  const rows = await query<{ id: string; arquivo: string; aba: string | null; linhas_lidas: number; linhas_importadas: number; linhas_ignoradas: number; quando: string; quem: string | null; avisos: { linha: number; motivo: string }[] }>(
    `SELECT i.id, i.arquivo, i.aba, i.linhas_lidas, i.linhas_importadas, i.linhas_ignoradas, to_char(i.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando, u.nome quem, i.avisos
     FROM importacoes i LEFT JOIN usuarios u ON u.id = i.criado_por ORDER BY i.criado_em DESC LIMIT 200`,
  );
  return (
    <>
      <PageHead titulo="Importações" kicker="Histórico das planilhas enviadas"><Link className="btn" href="/importar">Importar planilha</Link></PageHead>
      {rows.length === 0 ? <Vazio titulo="Nenhuma planilha importada ainda" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Quando</th><th>Arquivo</th><th>Por</th><th className="num">Importadas</th><th className="num">Fora</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.quando}</td>
                  <td>{r.arquivo}{r.aba && <div className="small muted">Aba {r.aba}</div>}
                    {r.avisos.length > 0 && (
                      <details className="small"><summary className="muted" style={{ cursor: "pointer" }}>Ver linhas que ficaram de fora</summary>
                        <ul>{r.avisos.slice(0, 40).map((a, i) => <li key={i}>Linha {a.linha}: {a.motivo}</li>)}</ul>
                      </details>
                    )}
                  </td>
                  <td className="small">{r.quem ?? "-"}</td>
                  <td className="num">{r.linhas_importadas}</td>
                  <td className="num">{r.linhas_ignoradas}</td>
                  <td className="toolbar" style={{ justifyContent: "flex-end" }}>
                    <Link className="btn btn-ghost btn-sm" href={`/lancamentos?importacao=${r.id}`}>Ver</Link>
                    <form action={desfazerAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <ConfirmButton mensagem={`Desfazer a importação de "${r.arquivo}"? Os ${r.linhas_importadas} lançamentos dela serão apagados.`}>Desfazer</ConfirmButton>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
