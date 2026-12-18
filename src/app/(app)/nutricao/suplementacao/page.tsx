import { Acervo } from "@/components/acervo";
import { AtletaLink } from "@/components/atleta-link";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { FormAcao } from "@/components/nutricao-forms";
import { data } from "@/lib/format";
import { permite } from "@/lib/permissoes";
import { exigirArea } from "@/server/auth";
import { query } from "@/server/db";
import { listarDispensacoes, saldoSuplementos } from "@/server/nutricao/acompanhamento";

export const metadata = { title: "Suplementação" };
const n1 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const OK: Record<string, string> = { dispensar: "Dispensação registrada: o estoque baixa quando a entrega for confirmada.", entregar: "Entrega confirmada: baixa feita no estoque.", cancelar: "Dispensação cancelada.", solicitar: "Requisição de suplementos aberta em Compras." };

export default async function Suplementacao({ searchParams }: { searchParams: Promise<{ ok?: string; req?: string }> }) {
  const u = await exigirArea("nutricao");
  if (!permite(u.perfil, "nut.nutricao", "dispensar")) notFound();
  const sp = await searchParams;
  const [s, disp, atletas] = await Promise.all([saldoSuplementos(u), listarDispensacoes(u), query<{ id: number; nome: string }>("SELECT id, nome FROM squad WHERE COALESCE(ativo, true) ORDER BY nome")]);
  const pend = disp.filter((d) => d.status === "pendente");
  return (
    <>
      <PageHead titulo="Suplementação" kicker={`Saldo em ${s.parametros.suplementos ?? "local não configurado"} · a baixa acontece na entrega confirmada`} />
      {sp.ok && OK[sp.ok] && <p className="alert alert-success" role="status" style={{ marginBottom: 14 }}>{OK[sp.ok]}{sp.req ? <> <Link href={`/compras/requisicoes/${sp.req}`}>Ver requisição</Link>.</> : null}</p>}
      <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Saldo</h2><span className="card-note">itens do catálogo na categoria Suplemento</span></div>
        {s.itens.length ? (
          <FormAcao tipo="suplemento" campos={{ acao: "solicitar" }} chave rotulo="Solicitar insumos (requisição de compra)">
            <Acervo><table><thead><tr><th>Suplemento</th><th className="num">{s.parametros.suplementos ?? "Local"}</th><th className="num">Almoxarifado</th><th className="num">A entregar</th><th>Validade mais próxima</th><th>Solicitar</th></tr></thead>
              <tbody>{s.itens.map((i) => (
                <tr key={i.id}><td>{i.descricao} <span className="small muted">{i.codigo}</span></td><td className={`num ${i.saldo_local < i.prescrito_pendente ? "neg" : ""}`}>{n1(i.saldo_local)} {i.unidade}</td>
                  <td className="num">{n1(i.saldo_almox)}</td><td className="num">{i.prescrito_pendente ? n1(i.prescrito_pendente) : "-"}</td><td>{i.validade_proxima ? data(i.validade_proxima) : "-"}</td>
                  <td><input name={`q_${i.id}`} inputMode="decimal" style={{ width: 90 }} aria-label={`Solicitar ${i.descricao}`} /></td></tr>
              ))}</tbody></table></Acervo>
            <label>Justificativa<input name="justificativa" maxLength={500} placeholder="Reposição do mês, novo protocolo..." /></label>
          </FormAcao>
        ) : <p className="small muted">Nenhum item na categoria Suplemento. Peça ao almoxarifado para cadastrar (Estoque &gt; Itens, categoria "Suplemento").</p>}
      </div>
      <div className="card stack table-wrap" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Entregas a confirmar</h2><span className="card-note">{pend.length} pendente(s)</span></div>
        {pend.length ? <Acervo><table><thead><tr><th>Dispensação</th><th>Atleta</th><th>Suplemento</th><th className="num">Qtd.</th><th>Posologia</th><th /></tr></thead>
          <tbody>{pend.map((d) => (
            <tr key={d.id}><td>{d.numero}<div className="small muted">{d.criado_em}</div></td><td><AtletaLink id={d.atleta_id}>{d.atleta}</AtletaLink></td><td>{d.item}</td><td className="num">{n1(d.quantidade)} {d.unidade}</td><td className="small">{d.posologia ?? ""}</td>
              <td><FormAcao tipo="suplemento" campos={{ acao: "entregar", id: d.id }} chave inline rotulo="Confirmar entrega">
                <input name="recebido_por" required minLength={2} maxLength={120} defaultValue={d.atleta} aria-label="Recebido por" style={{ width: 150 }} /></FormAcao>
                <details><summary className="small">Cancelar</summary><FormAcao tipo="suplemento" campos={{ acao: "cancelar", id: d.id }} inline perigo rotulo="Cancelar">
                  <input name="motivo" required minLength={5} placeholder="Motivo" aria-label="Motivo" /></FormAcao></details></td></tr>
          ))}</tbody></table></Acervo> : <p className="small muted">Nada a entregar.</p>}
        {s.itens.length > 0 && <details><summary className="btn btn-sm btn-ghost">Registrar dispensação</summary>
          <div style={{ marginTop: 8 }}><FormAcao tipo="suplemento" campos={{ acao: "dispensar", chave_envio: randomUUID() }} rotulo="Registrar">
            <div className="form-row">
              <label>Atleta<select name="atleta_id" required defaultValue="">{[<option key="" value="" disabled>Escolha</option>, ...atletas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)]}</select></label>
              <label>Suplemento<select name="item_id" required defaultValue="">{[<option key="" value="" disabled>Escolha</option>, ...s.itens.map((i) => <option key={i.id} value={i.id}>{i.descricao}</option>)]}</select></label>
              <label>Quantidade<input name="quantidade" required inputMode="decimal" /></label><label>Posologia<input name="posologia" maxLength={300} /></label>
            </div></FormAcao></div></details>}
      </div>
      <div className="card table-wrap">
        <div className="card-head"><h2>Últimas entregas</h2></div>
        <table><tbody>{disp.filter((d) => d.status !== "pendente").slice(0, 30).map((d) => (
          <tr key={d.id}><td>{d.numero}</td><td>{d.atleta}</td><td>{d.item}</td><td className="num">{n1(d.quantidade)} {d.unidade}</td>
            <td>{d.status === "entregue" ? <>{d.entregue_em} · {d.recebido_por}{d.lote ? ` · lote ${d.lote}` : ""}<div className="small muted">{d.movimento}</div></> : <span className="badge badge-muted">Cancelada</span>}</td></tr>
        ))}</tbody></table>
      </div>
    </>
  );
}
