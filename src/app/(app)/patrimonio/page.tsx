import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { data, moeda } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { STATUS_CONTRATO } from "@/lib/juridico/contratos";
import { ORGANIZACOES, PAPEIS, SITUACAO_DOC, SITUACOES_MANUTENCAO, TIPOS_DOCUMENTO } from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { painelPropriedades } from "@/server/patrimonio/imoveis";

export const metadata = { title: "CRAC Propriedades" };

const ALERTA: Record<string, { nome: string; badge: string }> = {
  vencida: { nome: "Vigência encerrada", badge: "badge-alerta" }, vence_em_breve: { nome: "Vence em breve", badge: "badge-atencao" },
  vigente: { nome: "Vigente", badge: "badge-ok" }, a_iniciar: { nome: "A iniciar", badge: "badge-info" }, indeterminada: { nome: "Prazo indeterminado", badge: "badge-ok" },
};
const diasTxt = (d: number | null) => (d == null ? "" : d < 0 ? `há ${-d} dia(s)` : d === 0 ? "hoje" : `em ${d} dia(s)`);

/** Painel da CRAC Propriedades: vigência das locações, manutenções abertas e documentos próximos do vencimento. */
export default async function PainelPatrimonio() {
  const u = await exigirArea("patrimonio");
  if (!permite(u.perfil, "pat.patrimonio", "ver")) notFound();
  const p = await painelPropriedades(u);
  const k = p.kpi;
  const cad = permite(u.perfil, "pat.patrimonio", "cadastrar");
  const kpi = (titulo: string, valor: React.ReactNode, nota: React.ReactNode, href: string, alerta = false) => (
    <Link href={href} className="card stack" style={{ gap: 4, textDecoration: "none", color: "inherit", borderColor: alerta ? "var(--danger)" : undefined }}>
      <span className="small muted" style={{ textTransform: "uppercase", letterSpacing: 0.6, fontWeight: 700 }}>{titulo}</span>
      <strong style={{ fontSize: "1.45rem" }}>{valor}</strong>
      <span className="small">{nota}</span>
    </Link>
  );
  return (
    <>
      <PageHead titulo="CRAC Propriedades" kicker={`${p.totais.imoveis} imóvel(is) e ${p.totais.espacos} espaço(s) · ${p.totais.proprios} próprio(s), ${p.totais.de_terceiros} de terceiros`}>
        {cad && <Link className="btn" href="/patrimonio/imoveis/novo">Cadastrar imóvel</Link>}
        {permite(u.perfil, "pat.patrimonio", "manutencao") && <Link className="btn btn-ghost" href="/patrimonio/manutencoes/nova">Abrir manutenção</Link>}
      </PageHead>
      <div className="toolbar"><Link href="/processos?tipo=guarda">Guarda e inventário</Link><Link href="/processos?tipo=depreciacao">Imobilizado por exercício</Link></div>
      {p.parametros.organizacao === "a_confirmar" && (
        <p className="alert alert-info" style={{ marginBottom: 14 }}>
          Organização a confirmar: o clube ainda não decidiu se a CRAC Propriedades é operação interna ou entidade própria. Até lá, as locações saem em nome de <strong>{p.parametros.entidade ?? "entidade não configurada"}</strong>.{" "}
          <Link href="/patrimonio/configuracao">Ver configuração</Link>
        </p>
      )}
      <div className="painel-kpis" style={{ marginBottom: 14 }}>
        {kpi("Locações vigentes", k.locacoes_vigentes, <>{k.vencendo ? <span className="neg">{k.vencendo} vencendo ou vencida(s)</span> : "nenhuma vencendo"}</>, "/patrimonio/locacoes", k.vencendo > 0)}
        {kpi("Aluguéis: a receber / a pagar", <span style={{ fontSize: "1.1rem" }}>{moeda(k.a_receber)} / {moeda(k.a_pagar)}</span>, "parcelas em aberto no financeiro", "/patrimonio/locacoes")}
        {kpi("Manutenções abertas", k.manut_abertas, k.manut_atrasadas ? <span className="neg">{k.manut_atrasadas} com prazo vencido</span> : "nenhuma atrasada", "/patrimonio/manutencoes", k.manut_atrasadas > 0)}
        {kpi("Documentos", k.docs_vencidos + k.docs_vencendo, <>{k.docs_vencidos ? <span className="neg">{k.docs_vencidos} vencido(s)</span> : "nenhum vencido"} · {k.docs_vencendo} vencendo em {p.parametros.dias_alerta_documento} dias</>, "/patrimonio/documentos?situacao=alerta", k.docs_vencidos > 0)}
      </div>

      <div className="card table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Vigência das locações</h2><span className="card-note">alerta {p.parametros.dias_alerta_locacao} dias antes do fim</span></div>
        {p.locacoes.length ? (
          <Acervo><table>
            <thead><tr><th>Imóvel</th><th>Clube</th><th>Contrato</th><th>Outra parte</th><th>Vigência</th><th>Situação</th><th className="num">Em aberto</th><th>Próx. vencimento</th></tr></thead>
            <tbody>{p.locacoes.map((l) => (
              <tr key={l.id}>
                <td><Link href={`/patrimonio/imoveis/${l.imovel_id}`}>{l.imovel}</Link></td>
                <td>{PAPEIS[l.papel].nome} <span className="small muted">({PAPEIS[l.papel].direcao})</span></td>
                <td>{l.contrato}</td>
                <td>{l.parte ?? "-"}</td>
                <td>{data(l.vigencia_inicio)} a {l.vigencia_fim ? data(l.vigencia_fim) : "indeterminado"}</td>
                <td>{l.alerta ? <><span className={`badge ${ALERTA[l.alerta].badge}`}>{ALERTA[l.alerta].nome}</span> <span className="small muted">{l.alerta === "vence_em_breve" || l.alerta === "vencida" ? diasTxt(l.dias) : ""}</span></>
                  : <span className={`badge ${STATUS_CONTRATO[l.situacao].badge}`}>{STATUS_CONTRATO[l.situacao].nome}</span>}</td>
                <td className="num">{l.titulo ? moeda(l.em_aberto) : <span className="small muted">sem título</span>}</td>
                <td>{l.proximo_vencimento ? data(l.proximo_vencimento) : "-"}</td>
              </tr>
            ))}</tbody>
          </table></Acervo>
        ) : <p className="small muted">Nenhuma locação. Abra o imóvel e use Minuta de locação.</p>}
      </div>

      <div className="grid grid-2">
        <div className="card table-wrap">
          <div className="card-head"><h2>Manutenções abertas</h2><Link className="card-note" href="/patrimonio/manutencoes">todas</Link></div>
          {p.manutencoes.length ? (
            <Acervo><table><thead><tr><th>Ordem</th><th>Local</th><th>Responsável</th><th>Prazo</th><th>Situação</th></tr></thead>
              <tbody>{p.manutencoes.slice(0, 15).map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/patrimonio/manutencoes/${m.id}`}>{m.numero}</Link><div className="small">{m.titulo}</div></td>
                  <td className="small">{m.local ?? "-"}</td><td className="small">{m.responsavel}</td>
                  <td className={m.atrasada ? "neg" : undefined}>{data(m.prazo)}{m.atrasada ? " · atrasada" : ""}</td>
                  <td><span className={`badge ${SITUACOES_MANUTENCAO[m.situacao].badge}`}>{SITUACOES_MANUTENCAO[m.situacao].nome}</span></td>
                </tr>
              ))}</tbody></table></Acervo>
          ) : <p className="small muted">Nenhuma ordem aberta.</p>}
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Documentos próximos do vencimento</h2><Link className="card-note" href="/patrimonio/documentos">todos</Link></div>
          {p.documentos.length ? (
            <Acervo><table><thead><tr><th>Documento</th><th>Imóvel</th><th>Validade</th><th>Situação</th></tr></thead>
              <tbody>{p.documentos.slice(0, 15).map((d) => (
                <tr key={d.id}>
                  <td>{TIPOS_DOCUMENTO[d.tipo]}{d.numero ? <span className="small muted"> nº {d.numero}</span> : null}</td>
                  <td><Link href={`/patrimonio/imoveis/${d.imovel_id}`}>{d.imovel}</Link></td>
                  <td>{d.validade ? data(d.validade) : "-"}</td>
                  <td><span className={`badge ${SITUACAO_DOC[d.situacao].badge}`}>{SITUACAO_DOC[d.situacao].nome}</span> <span className="small muted">{diasTxt(d.dias)}</span></td>
                </tr>
              ))}</tbody></table></Acervo>
          ) : <p className="small muted">Nenhum documento vencido ou vencendo em {p.parametros.dias_alerta_documento} dias.</p>}
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>Organização: {ORGANIZACOES[p.parametros.organizacao]}. Valores em aberto vêm das parcelas do financeiro ligadas ao contrato de cada locação.</p>
    </>
  );
}
