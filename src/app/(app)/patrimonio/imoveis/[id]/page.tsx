import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { CamposDocumento, FormAcao } from "@/components/patrimonio-forms";
import { data, moeda } from "@/lib/format";
import { STATUS_CONTRATO } from "@/lib/juridico/contratos";
import {
  CATEGORIAS_BEM, CATEGORIAS_IMOVEL, PAPEIS, SITUACAO_DOC, SITUACOES_BEM, SITUACOES_IMOVEL, SITUACOES_MANUTENCAO, TIPOS_DOCUMENTO, VINCULOS,
} from "@/lib/patrimonio/regras";
import { exigirArea } from "@/server/auth";
import { obterImovel } from "@/server/patrimonio/imoveis";
import { parametros } from "@/server/patrimonio/comum";

export const metadata = { title: "Imóvel" };
const ACAO: Record<string, string> = {
  criar: "Cadastrou", editar: "Alterou dados", documento: "Registrou documento", documento_renovado: "Renovou documento",
  locacao_vinculada: "Vinculou locação", locacao_desvinculada: "Desvinculou locação",
};
const OK: Record<string, string> = {
  salvo: "Cadastro salvo.", documento: "Documento registrado.", vincular_locacao: "Locação vinculada ao contrato.", desvincular_locacao: "Locação desvinculada.",
};
const diasTxt = (d: number | null) => (d == null ? "" : d < 0 ? `venceu há ${-d} dia(s)` : d === 0 ? "vence hoje" : `vence em ${d} dia(s)`);

export default async function Imovel({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const u = await exigirArea("patrimonio");
  const i = await obterImovel(u, (await params).id);
  if (!i) notFound();
  const sp = await searchParams;
  const prm = await parametros();
  const cad = i.pode_cadastrar;
  const end = [i.endereco, [i.cidade, i.uf].filter(Boolean).join("/"), i.cep ? `CEP ${i.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : null].filter(Boolean).join(" · ");
  return (
    <>
      <PageHead titulo={i.nome} kicker={`${i.codigo}${i.pai ? ` · espaço de ${i.pai}` : ""} · ${CATEGORIAS_IMOVEL[i.categoria]}`}>
        <Link className="btn btn-ghost" href={i.imovel_pai_id ? `/patrimonio/imoveis/${i.imovel_pai_id}` : "/patrimonio/imoveis"}>Voltar</Link>
        {cad && <Link className="btn btn-ghost" href={`/patrimonio/imoveis/${i.id}/editar`}>Editar</Link>}
      </PageHead>
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}</p>}

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Cadastro</h2><span className={`badge ${SITUACOES_IMOVEL[i.situacao].badge}`}>{SITUACOES_IMOVEL[i.situacao].nome}</span></div>
        <dl className="titulo-cab">
          <div><dt>Vínculo</dt><dd>{VINCULOS[i.tipo_vinculo]}</dd></div>
          {i.proprietario && <div><dt>Proprietário</dt><dd>{i.proprietario}</dd></div>}
          <div><dt>Responsável</dt><dd>{i.responsavel ?? "-"}</dd></div>
          <div><dt>Entidade</dt><dd>{i.entidade}</dd></div>
          <div><dt>Localização</dt><dd>{end || "-"}</dd></div>
          <div><dt>Matrícula</dt><dd>{i.matricula ?? "-"}</dd></div>
          <div><dt>Área</dt><dd>{i.area_m2 ? `${i.area_m2.toLocaleString("pt-BR")} m²` : "-"}</dd></div>
          <div><dt>Cadastrado em</dt><dd>{i.criado_em}</dd></div>
        </dl>
        {i.observacoes && <p className="small" style={{ marginTop: 8 }}>{i.observacoes}</p>}
      </div>

      <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Locações</h2><span className="card-note">contrato do Jurídico e parcelas do Financeiro</span></div>
        {i.locacoes.length ? (
          <table>
            <thead><tr><th>Clube</th><th>Contrato</th><th>Outra parte</th><th>Vigência</th><th>Situação</th><th>Título</th><th className="num">Liquidado</th><th className="num">Em aberto</th>{cad && <th />}</tr></thead>
            <tbody>{i.locacoes.map((l) => (
              <tr key={l.id}>
                <td>{PAPEIS[l.papel].nome}<div className="small muted">{PAPEIS[l.papel].direcao}</div></td>
                <td>{i.ve_contrato ? <Link href={`/juridico/contratos/${l.contrato_id}`}>{l.contrato}</Link> : l.contrato}<div className="small muted">{l.tipo}</div></td>
                <td>{l.parte ?? "-"}</td>
                <td>{data(l.vigencia_inicio)} a {l.vigencia_fim ? data(l.vigencia_fim) : "indeterminado"}{l.dias != null && (l.alerta === "vence_em_breve" || l.alerta === "vencida") ? <div className="small neg">{diasTxt(l.dias)}</div> : null}</td>
                <td><span className={`badge ${STATUS_CONTRATO[l.situacao].badge}`}>{STATUS_CONTRATO[l.situacao].nome}</span></td>
                <td>{l.titulo ? (i.ve_financeiro && l.titulo_id ? <Link href={`/financeiro/titulos/${l.titulo_id}`}>{l.titulo}</Link> : l.titulo) : <span className="small muted">{l.ativacao_situacao === "pendente_integracao" ? "aguarda integração" : "ainda não ativado"}</span>}
                  {l.titulo_tipo && <div className="small muted">{l.titulo_tipo === "pagar" ? "a pagar" : "a receber"}</div>}</td>
                <td className="num">{moeda(l.liquidado)}</td>
                <td className="num">{moeda(l.em_aberto)}{l.proximo_vencimento && <div className="small muted">próx. {data(l.proximo_vencimento)}</div>}</td>
                {cad && <td><details><summary className="small">Desvincular</summary>
                  <FormAcao alvo="imovel" id={i.id} acao="desvincular_locacao" rotulo="Desvincular" perigo extra={{ locacao_id: l.id }}>
                    <input name="motivo" required minLength={5} maxLength={500} placeholder="Motivo" aria-label="Motivo" />
                  </FormAcao></details></td>}
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="small muted">Nenhuma locação deste imóvel.</p>}
        {i.pode_minuta && i.situacao !== "desativado" && (
          <div className="toolbar">
            <Link className="btn btn-sm" href={`/juridico/minutas/nova?imovel=${i.id}&papel=locador`}>Minuta de locação: clube locador (a receber)</Link>
            <Link className="btn btn-sm btn-ghost" href={`/juridico/minutas/nova?imovel=${i.id}&papel=locatario`}>Minuta de locação: clube locatário (a pagar)</Link>
          </div>
        )}
        {cad && i.contratosLivres.length > 0 && (
          <FormAcao alvo="imovel" id={i.id} acao="vincular_locacao" rotulo="Vincular contrato existente" inline>
            <select name="contrato_id" required aria-label="Contrato de locação">{i.contratosLivres.map((k) => <option key={k.id} value={k.id}>{k.numero} · {k.tipo} · {k.parte ?? "-"} · {STATUS_CONTRATO[k.status as keyof typeof STATUS_CONTRATO]?.nome}</option>)}</select>
          </FormAcao>
        )}
        <p className="small muted">Parte contratante pelo clube: {prm.entidade ?? "não configurada"} (Patrimônio &gt; Configuração). Clube locador gera conta a receber; clube locatário, conta a pagar, na ativação do contrato.</p>
      </div>

      <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Documentos</h2></div>
        {i.documentos.length ? (
          <Acervo><table>
            <thead><tr><th>Documento</th><th>Local</th><th>Emissão</th><th>Validade</th><th>Situação</th><th>Arquivo</th>{cad && <th />}</tr></thead>
            <tbody>{i.documentos.map((d) => (
              <tr key={d.id} style={d.substituido ? { opacity: 0.6 } : undefined}>
                <td>{TIPOS_DOCUMENTO[d.tipo]}{d.numero ? ` nº ${d.numero}` : ""}{d.descricao && <div className="small muted">{d.descricao}</div>}</td>
                <td className="small">{d.imovel_id === i.id ? "este imóvel" : d.imovel}</td>
                <td>{d.emissao ? data(d.emissao) : "-"}</td><td>{d.validade ? data(d.validade) : "-"}</td>
                <td><span className={`badge ${SITUACAO_DOC[d.situacao].badge}`}>{SITUACAO_DOC[d.situacao].nome}</span><div className="small muted">{diasTxt(d.dias)}</div></td>
                <td>{d.tem_arquivo ? <a href={`/api/patrimonio/documentos/${d.id}`}>baixar</a> : "-"}</td>
                {cad && <td>{!d.substituido && d.imovel_id === i.id && <details><summary className="small">Renovar</summary>
                  <FormAcao alvo="imovel" id={i.id} acao="documento" rotulo="Registrar renovação" arquivo chave><CamposDocumento substitui={{ id: d.id, tipo: d.tipo }} /></FormAcao>
                </details>}</td>}
              </tr>
            ))}</tbody>
          </table></Acervo>
        ) : <p className="small muted">Nenhum documento registrado.</p>}
        {cad && <details><summary className="btn btn-sm btn-ghost">Registrar documento</summary>
          <div style={{ marginTop: 10 }}><FormAcao alvo="imovel" id={i.id} acao="documento" rotulo="Registrar documento" arquivo chave><CamposDocumento /></FormAcao></div>
        </details>}
      </div>

      {!i.imovel_pai_id && (
        <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
          <div className="card-head"><h2>Espaços</h2>{cad && <Link className="btn btn-sm btn-ghost" href={`/patrimonio/imoveis/novo?pai=${i.id}`}>Cadastrar espaço</Link>}</div>
          {i.espacos.length ? (
            <table><tbody>{i.espacos.map((e) => (
              <tr key={e.id}><td>{e.codigo}</td><td><Link href={`/patrimonio/imoveis/${e.id}`}>{e.nome}</Link></td><td>{CATEGORIAS_IMOVEL[e.categoria]}</td>
                <td><span className={`badge ${SITUACOES_IMOVEL[e.situacao].badge}`}>{SITUACOES_IMOVEL[e.situacao].nome}</span></td></tr>
            ))}</tbody></table>
          ) : <p className="small muted">Sem espaços cadastrados (vestiários, salas, lojas, campos).</p>}
        </div>
      )}

      <div className="grid grid-2" style={{ marginBottom: 14 }}>
        <div className="card table-wrap">
          <div className="card-head"><h2>Bens neste local</h2>{cad && <Link className="card-note" href="/patrimonio/bens/novo">cadastrar bem</Link>}</div>
          {i.bens.length ? (
            <table><tbody>{i.bens.map((b) => (
              <tr key={b.id}><td><Link href={`/patrimonio/bens/${b.id}`}>{b.codigo}</Link>{b.plaqueta && <div className="small muted">{b.plaqueta}</div>}</td><td>{b.descricao}<div className="small muted">{CATEGORIAS_BEM[b.categoria]} · {b.local}</div></td>
                <td><span className={`badge ${SITUACOES_BEM[b.situacao].badge}`}>{SITUACOES_BEM[b.situacao].nome}</span></td></tr>
            ))}</tbody></table>
          ) : <p className="small muted">Nenhum bem neste imóvel.</p>}
        </div>
        <div className="card table-wrap">
          <div className="card-head"><h2>Manutenções</h2>{i.pode_manutencao && <Link className="card-note" href={`/patrimonio/manutencoes/nova?imovel=${i.id}`}>abrir ordem</Link>}</div>
          {i.manutencoes.length ? (
            <table><tbody>{i.manutencoes.map((m) => (
              <tr key={m.id}><td><Link href={`/patrimonio/manutencoes/${m.id}`}>{m.numero}</Link></td><td>{m.titulo}<div className="small muted">{m.local} · {m.responsavel}</div></td>
                <td className={m.atrasada ? "neg" : undefined}>{data(m.prazo)}</td>
                <td><span className={`badge ${SITUACOES_MANUTENCAO[m.situacao].badge}`}>{SITUACOES_MANUTENCAO[m.situacao].nome}</span></td></tr>
            ))}</tbody></table>
          ) : <p className="small muted">Nenhuma ordem de manutenção.</p>}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Histórico</h2></div>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          {i.historico.map((h, n) => (
            <li key={n}>{h.quando} · {h.usuario ?? "sistema"} · {ACAO[h.acao] ?? h.acao}
              {h.detalhes.contrato ? ` ${String(h.detalhes.contrato)}` : ""}{h.detalhes.motivo ? `: ${String(h.detalhes.motivo)}` : ""}
              {h.detalhes.alteracoes ? ` (${Object.keys(h.detalhes.alteracoes as object).join(", ")})` : ""}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
