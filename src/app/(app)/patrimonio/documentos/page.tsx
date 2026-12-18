import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead, Vazio } from "@/components/ui";
import { data } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { SITUACAO_DOC, TIPOS_DOCUMENTO } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { listarDocumentos } from "@/server/patrimonio/imoveis";
import { parametros } from "@/server/patrimonio/comum";

export const metadata = { title: "Documentos dos imóveis" };

export default async function Documentos({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const u = await exigirArea("patrimonio");
  if (!permite(u.perfil, "pat.patrimonio", "ver")) notFound();
  const sp = await searchParams;
  const [l, prm] = await Promise.all([listarDocumentos(u, { situacao: sp.situacao }), parametros()]);
  const chip = (v: string | undefined, rot: string) => <Link className="chip" aria-current={sp.situacao === v ? "true" : undefined} href={v ? `/patrimonio/documentos?situacao=${v}` : "/patrimonio/documentos"}>{rot}</Link>;
  return (
    <>
      <PageHead titulo="Documentos e vencimentos" kicker={`Alerta ${prm.dias_alerta_documento} dias antes da validade · renove pelo imóvel (o documento anterior para de alertar)`} />
      <div className="toolbar no-print" style={{ marginBottom: 14 }}>
        {chip(undefined, "Todos")}{chip("alerta", "Vencidos e vencendo")}{chip("vencido", "Vencidos")}{chip("valido", "Válidos")}{chip("sem_validade", "Sem validade")}
      </div>
      {l.length === 0 ? <Vazio titulo="Nenhum documento" /> : (
        <div className="card table-wrap">
          <Acervo><table>
            <thead><tr><th>Documento</th><th>Imóvel</th><th>Emissão</th><th>Validade</th><th>Situação</th><th>Arquivo</th></tr></thead>
            <tbody>{l.map((d) => (
              <tr key={d.id}>
                <td>{TIPOS_DOCUMENTO[d.tipo]}{d.numero ? ` nº ${d.numero}` : ""}{d.descricao && <div className="small muted">{d.descricao}</div>}</td>
                <td><Link href={`/patrimonio/imoveis/${d.imovel_id}`}>{d.imovel}</Link><div className="small muted">{d.imovel_codigo}</div></td>
                <td>{d.emissao ? data(d.emissao) : "-"}</td><td>{d.validade ? data(d.validade) : "-"}</td>
                <td><span className={`badge ${SITUACAO_DOC[d.situacao].badge}`}>{SITUACAO_DOC[d.situacao].nome}</span>
                  {d.dias != null && <div className="small muted">{d.dias < 0 ? `venceu há ${-d.dias} dia(s)` : `em ${d.dias} dia(s)`}</div>}</td>
                <td>{d.tem_arquivo ? <a href={`/api/patrimonio/documentos/${d.id}`}>baixar</a> : "-"}</td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        </div>
      )}
    </>
  );
}
