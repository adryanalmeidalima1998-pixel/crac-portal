import { podeLegado } from "@/server/finance/escopo-legado";
import { redirect as redirecionarLegado } from "next/navigation";
import { SeletorTemporada } from "@/components/temporada-financeira";
import { temporadaFinanceira } from "@/server/finance/temporadas";
import Link from "next/link";
import { PageHead, Vazio } from "@/components/ui";
import { exigirUsuario } from "@/server/auth";
import { aba, abasGuardadas } from "@/server/folha/consultas";

export const metadata = { title: "Planilha original" };

const letra = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const fmt = (v: unknown) =>
  typeof v === "number" ? (Number.isInteger(v) ? v.toLocaleString("pt-BR") : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })) : v === null || v === undefined ? "" : String(v);

export default async function Planilha({ searchParams }: { searchParams: Promise<{ aba?: string; temporada?: string; importacao?: string }> }) {
  if(!await podeLegado(await exigirUsuario("editar")))redirecionarLegado("/financeiro/executivo"); // tem CPF e PIX: só Administrador e Financeiro
  const sp = await searchParams;
  const temporada = await temporadaFinanceira(sp);
  const g = await abasGuardadas(temporada.ano, sp.importacao);
  const seletor = <SeletorTemporada base="/planilha" temporada={temporada} />;
  if (!g) return <><PageHead titulo="Planilha original" />{seletor}<Vazio titulo={sp.importacao?"Lote indisponível para esta temporada":"Sem cópia de planilha neste exercício"}>
    {temporada.ano===2027 && <p>A projeção da folha usa apenas os totais da planilha. <Link href="/goiano">Consultar o orçamento do Goiano</Link></p>}
    <Link href="/importacoes">Consultar as importações anteriores</Link>
  </Vazio></>;
  const ordem = Math.max(0, Math.min(g.abas.length - 1, Number(sp.aba) || 0));
  const a = await aba(g.id, ordem);
  const linhas = a?.linhas ?? [];
  const cols = Math.min(40, Math.max(0, ...linhas.map((r) => r.length)));
  return (
    <>
      <PageHead titulo="Planilha original" kicker={`${g.arquivo} · importada em ${g.quando}`} />
      {seletor}
      <p className="alert alert-info" style={{ marginBottom: 14 }}>Cópia fiel dos valores de cada aba. Contém dados pessoais (CPF, PIX): visível só para Administrador e Financeiro.</p>
      <div className="card toolbar" style={{ marginBottom: 14, padding: 12 }}>
        {g.abas.map((x) => (
          <Link key={x.ordem} className="chip" aria-current={x.ordem === ordem ? "true" : undefined} href={`/planilha?temporada=${temporada.ano}&importacao=${g.id}&aba=${x.ordem}`}>{x.nome}</Link>
        ))}
      </div>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table style={{ fontSize: 12 }}>
          <thead><tr><th style={{ position: "sticky", left: 0, background: "#fafafa" }} />{Array.from({ length: cols }, (_, i) => <th key={i} style={{ textAlign: "center" }}>{letra(i)}</th>)}</tr></thead>
          <tbody>
            {linhas.map((r, i) => (
              <tr key={i}>
                <td className="muted" style={{ position: "sticky", left: 0, background: "#fafafa", fontSize: 11 }}>{i + 1}</td>
                {Array.from({ length: cols }, (_, j) => {
                  const v = r[j];
                  return <td key={j} className={typeof v === "number" ? "num" : undefined} style={{ whiteSpace: "nowrap", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis" }}>{fmt(v)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
