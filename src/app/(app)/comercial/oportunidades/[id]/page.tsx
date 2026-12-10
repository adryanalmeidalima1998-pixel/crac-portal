import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao, OportunidadeForm } from "@/components/oportunidade-forms";
import { data, moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import { ETAPAS, ORDEM_ETAPAS, ROTULO_ALTERACAO, type Etapa } from "@/lib/comercial/crm";
import { STATUS_CONTRATO, type StatusContrato } from "@/lib/juridico/contratos";
import { exigirArea } from "@/server/auth";
import { obterOportunidade, opcoesOportunidade } from "@/server/comercial/crm";

export const metadata = { title: "Oportunidade" };
const ACAO: Record<string, string> = {
  criar: "Criou", importar: "Atualizada pela planilha", editar: "Alterou dados", etapa: "Mudou a etapa", proposta: "Registrou proposta", proposta_aceita: "Proposta aceita",
  proposta_recusada: "Proposta recusada", tarefa: "Criou tarefa", tarefa_concluida: "Concluiu tarefa", contrapartida: "Incluiu contrapartida", contrapartida_status: "Atualizou contrapartida",
  vincular_contrato: "Vinculou contrato", desvincular_contrato: "Desvinculou contrato", minuta_gerada: "Minuta de contrato gerada", contrato_assinado: "Contrato assinado",
};
const CP: Record<string, { nome: string; badge: string }> = {
  prevista: { nome: "Prevista", badge: "badge-muted" }, em_execucao: { nome: "Em execução", badge: "badge-atencao" }, entregue: { nome: "Entregue", badge: "badge-ok" }, cancelada: { nome: "Cancelada", badge: "badge-muted" },
};
const fmt = (k: string, v: unknown) => (v === null || v === undefined || v === "" ? "vazio" : k === "valor" ? moeda(Number(v)) : k === "etapa" ? ETAPAS[v as Etapa]?.nome ?? String(v) : k === "data_retorno" ? data(String(v)) : String(v));

export default async function Oportunidade({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("comercial");
  const o = await obterOportunidade(u, (await params).id);
  if (!o) notFound();
  const sp = await searchParams;
  const ed = o.pode_editar;
  const hoje = hojeBR().iso;
  const op = ed ? await opcoesOportunidade() : null;
  return (
    <>
      <PageHead titulo={o.parceiro} kicker={`${o.numero} · ${o.cota ?? "sem cota"} · temporada ${o.temporada}`}>
        <Link className="btn btn-ghost" href="/comercial/funil">Funil</Link>
      </PageHead>
      {sp.ok && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>Registrado.</p>}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Situação</h2><span className={`badge ${ETAPAS[o.etapa].badge}`}>{ETAPAS[o.etapa].nome}</span></div>
        <dl className="titulo-cab">
          <div><dt>Valor</dt><dd>{o.valor != null ? moeda(o.valor) : "-"}</dd></div>
          <div><dt>Contato</dt><dd>{[o.contato_nome, o.contato_email, o.contato_telefone].filter(Boolean).join(" · ") || "-"}</dd></div>
          <div><dt>Responsável</dt><dd>{o.responsavel ?? "-"}</dd></div>
          <div><dt>Próximo passo</dt><dd>{o.proximo_passo ?? "-"}</dd></div>
          <div><dt>Retorno</dt><dd className={o.data_retorno && o.data_retorno < hoje && ETAPAS[o.etapa].aberta ? "neg" : undefined}>{o.data_retorno ? data(o.data_retorno) : "-"}</dd></div>
          <div><dt>Origem</dt><dd>{o.origem === "importacao" ? "Planilha comercial" : "Cadastro manual"} · {o.criado_em}</dd></div>
        </dl>
        {o.motivo_perda && <p className="small neg">Perdida: {o.motivo_perda}</p>}
        {o.observacoes && <p className="small" style={{ marginTop: 8 }}>{o.observacoes}</p>}
        {ed && (
          <div className="toolbar" style={{ marginTop: 10 }}>
            <FormAcao id={o.id} acao="etapa" rotulo="Mudar etapa" inline>
              <select name="etapa" defaultValue={o.etapa} aria-label="Etapa">{ORDEM_ETAPAS.map((e) => <option key={e} value={e}>{ETAPAS[e].nome}</option>)}</select>
              <input name="motivo" placeholder="Motivo (obrigatório se perdida)" maxLength={500} aria-label="Motivo" />
            </FormAcao>
          </div>
        )}
      </div>

      <div className="card stack" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Contrato</h2>{o.contrato && <span className={`badge ${STATUS_CONTRATO[o.contrato.status as StatusContrato]?.badge}`}>{STATUS_CONTRATO[o.contrato.status as StatusContrato]?.nome}</span>}</div>
        {o.contrato ? (
          <dl className="titulo-cab">
            <div><dt>Contrato</dt><dd>{o.ve_contrato ? <Link href={`/juridico/contratos/${o.contrato.id}`}>{o.contrato.numero}</Link> : o.contrato.numero}{o.contrato.aditivos ? ` · ${o.contrato.aditivos} aditivo(s)/distrato` : ""}</dd></div>
            <div><dt>Vigência</dt><dd>{data(o.contrato.vigencia_inicio)} a {o.contrato.vigencia_fim ? data(o.contrato.vigencia_fim) : "indeterminado"}</dd></div>
            <div><dt>Contratado</dt><dd>{moeda(o.contrato.valor_titulo ?? o.contrato.valor_contrato)} <span className="small muted">({o.contrato.titulo ? `título ${o.contrato.titulo}` : "valor do contrato, ainda não ativado"})</span></dd></div>
            <div><dt>Recebido</dt><dd>{moeda(o.contrato.recebido)} <span className="small muted">(baixas financeiras)</span></dd></div>
            <div><dt>A receber</dt><dd>{moeda(o.contrato.em_aberto)} em {o.contrato.parcelas} parcela(s)</dd></div>
          </dl>
        ) : <p className="small muted">Sem contrato vinculado.</p>}
        {ed && (
          <div className="toolbar">
            {!o.contrato && <Link className="btn btn-sm" href={`/juridico/minutas/nova?tipo=patrocinio&oportunidade=${o.id}`}>Gerar minuta de patrocínio</Link>}
            {o.contratosDoParceiro.length > 0 && !o.contrato && (
              <FormAcao id={o.id} acao="vincular" rotulo="Vincular contrato existente" inline>
                <select name="contrato_id" required aria-label="Contrato">{o.contratosDoParceiro.map((k) => <option key={k.id} value={k.id}>{k.numero} · {STATUS_CONTRATO[k.status as StatusContrato]?.nome}</option>)}</select>
              </FormAcao>
            )}
            {o.contrato && <FormAcao id={o.id} acao="vincular" rotulo="Desvincular" inline />}
          </div>
        )}
      </div>

      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card stack">
          <h2>Contrapartidas</h2>
          {o.contrapartidas.length === 0 ? <p className="small muted">Nenhuma contrapartida.</p> : (
            <ul style={{ margin: 0, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {o.contrapartidas.map((x) => (
                <li key={x.id} className="req-item" style={{ padding: 10 }}>
                  <div className="toolbar" style={{ justifyContent: "space-between" }}><strong>{x.descricao}</strong><span className={`badge ${CP[x.status].badge}`}>{CP[x.status].nome}</span></div>
                  <span className="small muted">{[x.quantidade, x.prazo && `até ${data(x.prazo)}`, x.entregue_em && `entregue em ${data(x.entregue_em)}`, x.evidencia, x.lote && `da planilha (${x.lote})`].filter(Boolean).join(" · ")}</span>
                  {ed && x.status !== "entregue" && x.status !== "cancelada" && (
                    <FormAcao id={o.id} acao="contrapartida_status" rotulo="Atualizar" inline extra={{ contrapartida_id: x.id }}>
                      <select name="status" defaultValue={x.status === "prevista" ? "em_execucao" : "entregue"} aria-label="Situação"><option value="em_execucao">Em execução</option><option value="entregue">Entregue</option><option value="cancelada">Cancelada</option></select>
                      <input name="evidencia" placeholder="Evidência (foto, link)" maxLength={500} aria-label="Evidência" />
                    </FormAcao>
                  )}
                </li>
              ))}
            </ul>
          )}
          {ed && (
            <details className="acao"><summary className="btn btn-ghost btn-sm">Incluir contrapartida</summary>
              <FormAcao id={o.id} acao="contrapartida" rotulo="Incluir">
                <div className="form-row"><label style={{ gridColumn: "span 2" }}>Descrição<input name="descricao" required maxLength={300} /></label><label>Quantidade<input name="quantidade" maxLength={40} /></label><label>Prazo<input type="date" name="prazo" /></label></div>
              </FormAcao>
            </details>
          )}
        </div>
        <div className="card stack">
          <h2>Propostas</h2>
          {o.propostas.length === 0 ? <p className="small muted">Nenhuma proposta registrada.</p> : (
            <ul className="small" style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
              {o.propostas.map((p) => (
                <li key={p.id}><strong>v{p.versao} · {moeda(p.valor)}</strong> · enviada {data(p.enviada_em)}{p.validade ? ` · válida até ${data(p.validade)}` : ""} · {p.status}{p.descricao ? <div className="muted">{p.descricao}</div> : null}
                  {ed && p.status === "enviada" && <div className="toolbar"><FormAcao id={o.id} acao="proposta_aceita" rotulo="Aceita" inline extra={{ proposta_id: p.id }} /><FormAcao id={o.id} acao="proposta_recusada" rotulo="Recusada" inline extra={{ proposta_id: p.id }} /></div>}
                </li>
              ))}
            </ul>
          )}
          {ed && (
            <details className="acao"><summary className="btn btn-ghost btn-sm">Registrar proposta</summary>
              <FormAcao id={o.id} acao="proposta" rotulo="Registrar">
                <div className="form-row"><label>Valor (R$)<input name="valor" required inputMode="decimal" /></label><label>Enviada em<input type="date" name="enviada_em" required defaultValue={hoje} /></label><label>Validade<input type="date" name="validade" /></label></div>
                <label>Descrição<input name="descricao" maxLength={2000} /></label>
              </FormAcao>
            </details>
          )}
          <h2 style={{ marginTop: 8 }}>Tarefas</h2>
          {o.tarefas.length === 0 ? <p className="small muted">Nenhuma tarefa.</p> : (
            <ul className="small" style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
              {o.tarefas.map((t) => (
                <li key={t.id} style={{ textDecoration: t.concluida_em ? "line-through" : undefined }}>
                  {t.descricao} <span className={t.prazo && !t.concluida_em && t.prazo < hoje ? "neg" : "muted"}>{t.prazo ? `· até ${data(t.prazo)}` : ""} {t.responsavel ? `· ${t.responsavel}` : ""}</span>
                  {ed && !t.concluida_em && <FormAcao id={o.id} acao="concluir_tarefa" rotulo="Concluir" inline extra={{ tarefa_id: t.id }} />}
                </li>
              ))}
            </ul>
          )}
          {ed && (
            <details className="acao"><summary className="btn btn-ghost btn-sm">Nova tarefa</summary>
              <FormAcao id={o.id} acao="tarefa" rotulo="Criar tarefa">
                <div className="form-row"><label style={{ gridColumn: "span 2" }}>Descrição<input name="descricao" required maxLength={300} /></label><label>Prazo<input type="date" name="prazo" /></label></div>
              </FormAcao>
            </details>
          )}
        </div>
      </div>

      <div className="grid grid-2">
        {ed && op && (
          <details className="card acao"><summary className="btn btn-ghost btn-sm">Editar dados da oportunidade</summary>
            <OportunidadeForm o={o} parceiros={op.parceiros} usuarios={op.usuarios} temporada={o.temporada} />
          </details>
        )}
        <div className="card stack">
          <h2>Histórico</h2>
          <ol className="historico">
            {o.historico.map((h, i) => (
              <li key={i}>
                <strong>{ACAO[h.acao] ?? h.acao}</strong> <span className="small muted">por {h.usuario ?? "-"} em {h.quando}</span>
                {h.lote && <div className="small">Lote <Link href={`/comercial/importacoes/${h.lote_id}`}>{h.lote}</Link>{typeof h.alteracoes._linha === "string" ? ` · ${h.alteracoes._linha}` : typeof h.alteracoes.aba === "string" ? ` · ${String(h.alteracoes.aba)} linha ${String(h.alteracoes.linha)}` : ""}</div>}
                {h.de_etapa && h.para_etapa && h.de_etapa !== h.para_etapa && <div className="small">{ETAPAS[h.de_etapa as Etapa]?.nome} → {ETAPAS[h.para_etapa as Etapa]?.nome}</div>}
                {Object.entries(h.alteracoes).filter(([k, v]) => !k.startsWith("_") && Array.isArray(v) && k !== "etapa").map(([k, v]) => (
                  <div key={k} className="small">{ROTULO_ALTERACAO[k as keyof typeof ROTULO_ALTERACAO] ?? k}: {fmt(k, (v as unknown[])[0])} → {fmt(k, (v as unknown[])[1])}</div>
                ))}
                {typeof h.alteracoes.contrato === "string" && <div className="small">Contrato {h.alteracoes.contrato}</div>}
                {h.motivo && <div className="small">{h.motivo}</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
