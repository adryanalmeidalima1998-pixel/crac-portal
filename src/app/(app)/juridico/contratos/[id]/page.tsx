import { Acervo } from "@/components/acervo";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { AtletaLink } from "@/components/atleta-link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { AcaoContrato, AnexarContrato } from "@/components/contrato-acoes";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { CONDICOES, ESPECIES, PERIODICIDADE, STATUS_CONTRATO } from "@/lib/juridico/contratos";
import { exigirArea } from "@/server/auth";
import { obterContrato } from "@/server/juridico/contratos";
import { one } from "@/server/db";
import { podeArea } from "@/lib/permissoes";

export const metadata = { title: "Contrato" };

const ACAO: Record<string, string> = {
  criar: "Criou a minuta", editar: "Alterou os dados", gerar_versao: "Gerou versão", enviar_revisao: "Enviou para revisão jurídica", devolver: "Devolveu para ajustes",
  revisar: "Concluiu a revisão jurídica", aprovar: "Aprovou", assinar: "Registrou a assinatura", cancelar: "Cancelou", anexar: "Anexou arquivo",
  ativar: "Ativou no financeiro", reprocessar_ativacao: "Reprocessou a ativação", ativacao_pendente: "Ativação pendente da integração",
  aditivo_criado: "Aditivo criado", distrato_criado: "Distrato criado", aditivo_aplicado: "Aditivo aplicado às parcelas", distrato_aplicado: "Distrato aplicado às parcelas",
  aditivo_registrado: "Aditivo registrado", distrato_registrado: "Distrato registrado", distratado: "Contrato distratado",
};
const OK: Record<string, string> = {
  minuta: "Minuta gerada: Word e PDF disponíveis em Versões. Nada foi lançado no financeiro.", gerar_versao: "Nova versão gerada.", enviar_revisao: "Enviado para revisão jurídica.",
  devolver: "Devolvido para ajustes.", revisar: "Revisão jurídica concluída.", aprovar: "Contrato aprovado.", assinar: "Assinatura registrada.", cancelar: "Minuta cancelada.", ativar: "Ativação processada.",
};
const ATIV: Record<string, string> = { nao_ativado: "Não ativado", ativado: "Ativado", pendente_integracao: "Pendente da integração financeira", sem_financeiro: "Sem efeito financeiro" };
const kb = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

export default async function Contrato({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await exigirArea("juridico");
  const k = await obterContrato(u, (await params).id);
  if (!k) notFound();
  const sp = await searchParams;
  const hoje = hojeBR().iso;
  // Locação da CRAC Propriedades ligada a este contrato (ou ao contrato inicial do aditivo).
  const imovel = await one<{ id: string; nome: string; papel: string }>(
    "SELECT i.id, i.codigo || ' · ' || i.nome nome, l.papel FROM pat_locacoes l JOIN pat_imoveis i ON i.id = l.imovel_id WHERE l.contrato_id = $1", [k.contrato_pai_id ?? k.id]);
  const ok = sp.ok ? OK[sp.ok] : null;
  const ativ = sp.situacao === "ativado" ? ` Financeiro: ${sp.titulo ? `título ${sp.titulo}` : "título reaproveitado"}${sp.parcelas ? `, ${sp.parcelas} parcela(s) criada(s), ${sp.reaproveitadas} reaproveitada(s)` : ""}.`
    : sp.situacao === "nao_ativado" && sp.motivo ? ` Financeiro ainda não ativado: ${sp.motivo}` : sp.situacao === "pendente_integracao" ? " Financeiro: pendente da integração." : "";
  const decide = (["revisar", "aprovar", "assinar"] as const).filter((a) => k.pode[a]);
  return (
    <>
      <PageHead titulo={k.numero} kicker={`${ESPECIES[k.especie]} · ${k.tipo} · ${k.entidade}`}>
        {k.versao_atual > 0 && <a className="btn btn-ghost" href={`/api/juridico/contratos/${k.id}/versoes/${k.versao_atual}?formato=docx`}>Word v{k.versao_atual}</a>}
        {k.versao_atual > 0 && <a className="btn btn-ghost" href={`/api/juridico/contratos/${k.id}/versoes/${k.versao_atual}?formato=pdf`} target="_blank" rel="noopener">PDF v{k.versao_atual}</a>}
        {k.contrato_pai_id ? <Link className="btn btn-ghost" href={`/juridico/contratos/${k.contrato_pai_id}`}>Contrato inicial</Link> : <Link className="btn btn-ghost" href="/juridico/contratos">Voltar</Link>}
      </PageHead>
      {ok && <p className={`alert ${sp.repetido ? "alert-info" : "alert-success"}`} role="status" style={{ marginBottom: 14 }}>{sp.repetido ? "Essa confirmação já tinha sido registrada. Nada foi gravado de novo." : ok + ativ}</p>}
      {decide.length > 0 && <p className="alert alert-info" style={{ marginBottom: 14 }}>Esta minuta aguarda você: {decide.map((a) => ({ revisar: "revisão jurídica", aprovar: "aprovação", assinar: "registro da assinatura" })[a]).join(", ")}.</p>}

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head">
          <h2>{k.partes.map((p) => p.nome).join(" · ")}</h2>
          <span style={{ display: "flex", gap: 6 }}><span className={`badge ${STATUS_CONTRATO[k.situacao].badge}`}>{STATUS_CONTRATO[k.situacao].nome}</span>{k.versao_atual > 0 && <span className="badge badge-muted">versão {k.versao_atual}</span>}</span>
        </div>
        <p style={{ marginBottom: 12 }}>{k.objeto}</p>
        <dl className="titulo-cab">
          <div><dt>Partes</dt><dd>{k.partes.map((p) => <div key={p.ordem}>{p.papel}: <AtletaLink id={k.atleta?.parceiro_id === p.parceiro_id ? k.atleta.id : null}>{p.nome}</AtletaLink>{p.representante ? ` (${p.representante})` : ""}</div>)}</dd></div>
          {k.atleta && !k.partes.some(p => p.parceiro_id === k.atleta?.parceiro_id) && <div><dt>Atleta vinculado</dt><dd><AtletaLink id={k.atleta.id}>{k.atleta.nome}</AtletaLink></dd></div>}
          <div><dt>Vigência</dt><dd>{data(k.vigencia_inicio)} a {k.vigencia_fim ? data(k.vigencia_fim) : "indeterminado"}</dd></div>
          {k.data_efeito && <div><dt>Data de efeito</dt><dd>{data(k.data_efeito)}</dd></div>}
          <div><dt>Valor</dt><dd>{moeda(k.valor_total)}{k.parcelas_qtd ? ` em ${k.parcelas_qtd}x ${PERIODICIDADE[k.intervalo_meses]}` : ""}</dd></div>
          <div><dt>Pagamento</dt><dd>{k.forma_pagamento ?? "-"}{k.primeiro_vencimento ? ` · 1º venc. ${data(k.primeiro_vencimento)}` : ""}</dd></div>
          <div><dt>Revisão jurídica</dt><dd>{k.versao_revisada ? `versão ${k.versao_revisada}` : "-"}</dd></div>
          <div><dt>Assinatura</dt><dd>{k.data_assinatura ? data(k.data_assinatura) : "-"}</dd></div>
          <div><dt>Elaborado por</dt><dd>{k.criador} em {k.criado_em}</dd></div>
          {imovel && <div><dt>Imóvel (locação)</dt><dd>{podeArea(u.perfil, "patrimonio") ? <Link href={`/patrimonio/imoveis/${imovel.id}`}>{imovel.nome}</Link> : imovel.nome} <span className="small muted">{imovel.papel === "locador" ? "clube locador" : "clube locatário"}</span></dd></div>}
          {k.contrato_pai_id && <div><dt>Contrato inicial</dt><dd><Link href={`/juridico/contratos/${k.contrato_pai_id}`}>{k.pai_numero}</Link></dd></div>}
        </dl>
      </div>

      {(k.pode.editar || k.pode.enviar_revisao || k.pode.devolver || decide.length > 0 || k.pode.cancelar || k.pode_aditivo || k.pode_ativar) && (
        <div className="card stack" style={{ marginBottom: 14 }}>
          <h2>{decide.length ? "Sua decisão" : "Ações"}</h2>
          <div className="grid grid-2">
            {k.pode.editar && <div className="toolbar"><Link className="btn btn-ghost" href={`/juridico/contratos/${k.id}/editar`}>Ajustar dados e gerar nova versão</Link></div>}
            {k.pode.enviar_revisao && <details className="acao"><summary className="btn">Enviar para revisão jurídica</summary><AcaoContrato id={k.id} acao="enviar_revisao" chave={randomUUID()} /></details>}
            {k.pode.revisar && <details className="acao" open><summary className="btn">Concluir revisão (versão {k.versao_atual})</summary><AcaoContrato id={k.id} acao="revisar" chave={randomUUID()} /></details>}
            {k.pode.aprovar && <details className="acao" open><summary className="btn">Aprovar</summary><AcaoContrato id={k.id} acao="aprovar" chave={randomUUID()} /></details>}
            {k.pode.assinar && <details className="acao" open><summary className="btn">Registrar assinatura</summary><AcaoContrato id={k.id} acao="assinar" chave={randomUUID()} hoje={hoje} /></details>}
            {k.pode.devolver && <details className="acao"><summary className="btn btn-ghost">Devolver para ajustes</summary><AcaoContrato id={k.id} acao="devolver" chave={randomUUID()} /></details>}
            {k.pode_ativar && <details className="acao"><summary className="btn">{k.ativacao_situacao === "ativado" ? "Reprocessar ativação" : "Ativar no financeiro"}</summary><AcaoContrato id={k.id} acao="ativar" chave={randomUUID()} /></details>}
            {k.pode_aditivo && (
              <div className="toolbar">
                <Link className="btn btn-ghost" href={`/juridico/minutas/nova?pai=${k.id}&especie=aditivo`}>Novo aditivo</Link>
                {!k.filhos.some((f) => f.especie === "distrato" && f.status !== "cancelado") && <Link className="btn btn-ghost" href={`/juridico/minutas/nova?pai=${k.id}&especie=distrato`}>Distrato</Link>}
              </div>
            )}
            {k.pode.cancelar && <details className="acao"><summary className="btn btn-danger">Cancelar minuta</summary><AcaoContrato id={k.id} acao="cancelar" chave={randomUUID()} perigo /></details>}
          </div>
        </div>
      )}

      {k.especie === "contrato" && (
        <div className="card table-wrap" style={{ marginBottom: 14 }}>
          <div className="card-head">
            <h2>Financeiro</h2>
            <span className="card-note">
              {k.financeiro === "nenhum" ? "Tipo sem efeito financeiro" : `${k.financeiro === "receber" ? "A receber" : "A pagar"} · ativação ${CONDICOES[k.condicao_ativacao].toLowerCase()} · ${ATIV[k.ativacao_situacao]}`}
              {k.titulo_id && <> · <Link href={`/financeiro/titulos/${k.titulo_id}`}>título {k.titulo_numero}</Link></>}
            </span>
          </div>
          {k.parcelas.length === 0 ? <p className="small muted">{k.financeiro === "nenhum" ? "" : "Nenhuma parcela no financeiro. A minuta, a revisão e a aprovação não lançam nada; as parcelas nascem na ativação."}</p> : (
            <Acervo><table>
              <thead><tr><th>Parcela</th><th>Vencimento</th><th>Origem</th><th className="num">Valor</th><th className="num">Pago</th><th>Situação</th></tr></thead>
              <tbody>
                {k.parcelas.map((p) => (
                  <tr key={p.numero}>
                    <td>{p.numero}</td><td>{data(p.vencimento)}</td><td className="small">{p.origem ?? "-"}</td><td className="num">{moeda(p.valor)}</td>
                    <td className="num">{p.baixado ? moeda(p.baixado) : "-"}</td>
                    <td>{p.baixado >= p.valor ? <span className="badge badge-ok">Liquidada</span> : p.baixado > 0 ? <span className="badge badge-atencao">Parcial</span> : p.vencimento < hoje ? <span className="badge badge-alerta">Vencida</span> : <span className="badge badge-muted">Em aberto</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table></Acervo>
          )}
        </div>
      )}

      {k.filhos.length > 0 && (
        <div className="card stack" style={{ marginBottom: 14 }}>
          <h2>{k.especie === "contrato" ? "Aditivos e distrato" : "Outros instrumentos deste contrato"}</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {k.filhos.map((f) => (
              <li key={f.id}><Link href={`/juridico/contratos/${f.id}`}><strong>{f.numero}</strong></Link> · {ESPECIES[f.especie]} · {STATUS_CONTRATO[f.status].nome}{f.data_efeito ? ` · efeito ${data(f.data_efeito)}` : ""}{f.valor_total ? ` · ${moeda(f.valor_total)}` : ""}{f.ativacao_situacao === "ativado" ? " · aplicado ao financeiro" : ""}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-2">
        <div className="card stack">
          <h2>Versões da minuta</h2>
          <ul className="small" style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {k.versoes.map((v) => (
              <li key={v.versao}>
                <strong>Versão {v.versao}</strong>{v.versao === k.versao_revisada ? " (revisada pelo jurídico)" : ""} · {v.usuario ?? "-"} em {v.quando}{v.modelo_origem === "demonstracao" ? " · modelo de demonstração" : " · modelo do jurídico"}
                {v.comentario && <div className="muted">{v.comentario}</div>}
                <div><a href={`/api/juridico/contratos/${k.id}/versoes/${v.versao}?formato=docx`}>Word ({kb(v.tamanho)})</a> · <a href={`/api/juridico/contratos/${k.id}/versoes/${v.versao}?formato=pdf`} target="_blank" rel="noopener">PDF</a></div>
              </li>
            ))}
          </ul>
          <h2 style={{ marginTop: 8 }}>Anexos</h2>
          {k.anexos.length === 0 ? <p className="small muted">Nenhum anexo.</p> : (
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {k.anexos.map((a) => <li key={a.id}><a href={`/api/juridico/contratos/${k.id}/anexos/${a.id}`}>{a.nome}</a>{a.descricao ? ` · ${a.descricao}` : ""} <span className="muted">· desde a versão {a.versao} · {kb(a.tamanho)} · {a.usuario ?? "-"}</span></li>)}
            </ul>
          )}
          {k.pode_anexar && <AnexarContrato id={k.id} />}
        </div>
        <div className="card stack">
          <h2>Histórico</h2>
          <ol className="historico">
            {k.historico.map((h, i) => (
              <li key={i}>
                <strong>{ACAO[h.acao] ?? h.acao}{h.versao ? ` (v${h.versao})` : ""}</strong> <span className="small muted">por {h.usuario ?? "-"} em {h.quando}</span>
                {h.motivo && <div className="small">{h.motivo}</div>}
                {typeof h.detalhes.titulo === "string" && <div className="small">Título {String(h.detalhes.titulo)} · {String(h.detalhes.parcelas_criadas ?? 0)} criada(s), {String(h.detalhes.parcelas_reaproveitadas ?? 0)} reaproveitada(s)</div>}
                {Array.isArray(h.detalhes.removidas) && <div className="small">{h.detalhes.removidas.length} parcela(s) em aberto substituída(s){typeof h.detalhes.novas === "number" ? `, ${h.detalhes.novas} nova(s)` : ""}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
