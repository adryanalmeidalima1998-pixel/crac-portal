import { Acervo } from "@/components/acervo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm, SubmitButton } from "@/scouting/ds/form";
import { FieldSvg } from "@/scouting/ds/field";
import { collectionPath, SHADOW_FORMATIONS, SHADOW_SLOTS, type CollectionKind } from "../collections";
import { getCollection, listCollections } from "../collection-queries";
import { deleteCollection, removeCollectionPlayer, saveCollection, saveCollectionPlayer } from "../collection-actions";
import { latestByKeys, playersByIds, scoutContext, searchPlayers } from "../queries";
import { PrintButton } from "../client";
import { Empty, PageHead, PlayerLink } from "../ui";
import type { ShadowFormation } from "../collections";

export type CollectionParams = { id?: string; q?: string; atleta?: string; posicao?: string };

export async function CollectionsPage({ kind, sp }: { kind: CollectionKind; sp: CollectionParams }) {
  const ctx = await scoutContext();
  const tenantId = ctx.tenant.id;
  const base = collectionPath(kind);
  const shadow = kind === "shadow";
  const canWrite = ctx.role !== "viewer";
  const id = z.string().uuid().safeParse(sp.id);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const [collections, selected, linkedPlayers] = await Promise.all([
    listCollections(tenantId, kind),
    id.success ? getCollection(tenantId, kind, id.data) : null,
    typeof sp.atleta === "string" ? playersByIds(tenantId, [sp.atleta]) : [],
  ]);
  if (sp.id && !selected) notFound();
  const linked = linkedPlayers[0];
  const href = (id: string) => `${base}?id=${id}${linked ? `&atleta=${linked.id}#adicionar` : ""}`;
  return (
    <>
      <PageHead eyebrow="Recrutamento" title={shadow ? "Times Shadow" : "Listas preferenciais"} />
      {linked && !selected && <p>Escolha onde adicionar <b>{linked.name}</b>.</p>}
      <div className="stack">
        <section className="card no-print">
          <h2>{shadow ? "Seus times" : "Suas listas"}</h2>
          {collections.length ? <div className="table-wrap">
            <Acervo><table><thead><tr><th>Nome</th>{shadow && <th>Formação</th>}<th className="num">Atletas</th><th>Atualizado</th></tr></thead>
              <tbody>{collections.map((c) => (
                <tr key={c.id} className={selected?.collection.id === c.id ? "sc-current" : undefined}>
                  <td><Link href={href(c.id)}><b>{c.name}</b></Link></td>
                  {shadow && <td>{c.formation}</td>}<td className="num">{c.athleteCount}</td><td>{c.updatedAt.toLocaleDateString("pt-BR")}</td>
                </tr>
              ))}</tbody>
            </table></Acervo>
          </div> : <p className="small muted">{shadow ? "Nenhum time criado." : "Nenhuma lista criada."}</p>}
          {canWrite && <details open={!collections.length} style={{ marginTop: 12 }}>
            <summary>{shadow ? "Criar time" : "Criar lista"}</summary>
            <ActionForm action={saveCollection}>
              <input type="hidden" name="kind" value={kind} />
              {linked && <input type="hidden" name="returnPlayer" value={linked.id} />}
              <div className="form-row">
                <label>Nome<input name="name" minLength={2} maxLength={100} required /></label>
                {shadow && <label>Formação<select name="formation">{SHADOW_FORMATIONS.map((v) => <option key={v}>{v}</option>)}</select></label>}
              </div>
              <label>Observações<textarea name="notes" maxLength={2000} rows={2} /></label>
              <div><SubmitButton>Criar</SubmitButton></div>
            </ActionForm>
          </details>}
        </section>
        {selected && <CollectionDetail tenantId={tenantId} data={selected} canWrite={canWrite} q={q} preferredSlot={sp.posicao} linked={linked} />}
      </div>
    </>
  );
}

type Detail = NonNullable<Awaited<ReturnType<typeof getCollection>>>;
type Linked = Awaited<ReturnType<typeof playersByIds>>[number];

async function CollectionDetail({ tenantId, data, canWrite, q, preferredSlot, linked }: {
  tenantId: string; data: Detail; canWrite: boolean; q: string; preferredSlot?: string; linked?: Linked;
}) {
  const { collection, players } = data;
  const base = collectionPath(collection.kind);
  const page = `${base}?id=${collection.id}`;
  const slots = collection.formation ? SHADOW_SLOTS[collection.formation] : [];
  const validSlot = slots.find((s) => s.id === preferredSlot);
  const inCollection = new Set(players.map((p) => p.playerKey));
  const [latest, matches] = await Promise.all([
    latestByKeys(tenantId, [...inCollection]),
    canWrite && q.length >= 2 ? searchPlayers(tenantId, { q, eligibleOnly: false }, 30) : null,
  ]);
  const candidates = [...new Map<string, Linked>([...(linked ? [linked] : []), ...(matches?.rows ?? [])]
    .filter((p) => !inCollection.has(p.playerKey)).map((p) => [p.id, p])).values()];
  const bySlot = new Map(slots.map((s) => [s.id, players.filter((p) => p.slot === s.id)]));
  return (
    <article className="stack">
      <section className="card">
        <PageHead eyebrow={collection.formation ?? "Lista preferencial"} title={collection.name} sub={collection.notes}>
          <PrintButton label={collection.formation ? "Gerar PDF do time" : "Gerar PDF da lista"} />
        </PageHead>
        {collection.formation && <div className="sc-shadow-wrap" role="region" aria-label="Campo do Time Shadow">
          <div className="sc-shadow-pitch">
            <svg viewBox="0 0 68 105" preserveAspectRatio="none" aria-hidden="true"><FieldSvg field={{ orientation: "v", type: "full", style: "grass", length: 105, width: 68 }} /></svg>
            <span className="sc-shadow-direction">↑ Ataque</span>
            {slots.map((s) => {
              const assigned = bySlot.get(s.id) ?? [];
              const content = <><strong>{s.id}</strong>{assigned.slice(0, 3).map((p) => <span key={p.id} title={p.name}>{p.name}</span>)}{assigned.length > 3 && <small>+{assigned.length - 3} opções</small>}</>;
              const style = { left: `${s.x}%`, top: `${s.y}%` };
              return canWrite ? <Link key={s.id} href={`${page}&posicao=${s.id}${linked ? `&atleta=${linked.id}` : ""}#adicionar`} className="sc-shadow-slot" style={style} aria-label={`${s.name}, ${assigned.length} opções`}>{content}</Link>
                : <div key={s.id} className="sc-shadow-slot" style={style} aria-label={s.name}>{content}</div>;
            })}
          </div>
        </div>}
        {!players.length ? <Empty title="Nenhum atleta salvo">{canWrite ? "Busque na base abaixo ou use o atalho na ficha de um atleta." : undefined}</Empty> : (
          <div className="table-wrap">
            <table><thead><tr>{collection.formation && <th>Posição no campo</th>}<th>Atleta</th><th>Prioridade</th><th>Notas</th>{canWrite && <th className="no-print" />}</tr></thead>
              <tbody>{players.map((p) => {
                const current = latest.get(p.playerKey);
                return <tr key={p.id}>
                  {collection.formation && <td>{slots.find((s) => s.id === p.slot)?.name ?? p.slot}</td>}
                  <td>{current ? <PlayerLink id={current.id} name={p.name} sub={`${current.team} · ${current.positions}`} /> : <><b>{p.name}</b><div className="small muted">{p.team} · {p.positions}</div></>}</td>
                  <td>{p.priority}</td><td>{p.notes || "–"}</td>
                  {canWrite && <td className="no-print">
                    <details><summary>Editar</summary>
                      <ActionForm action={saveCollectionPlayer}>
                        <input type="hidden" name="collectionId" value={collection.id} /><input type="hidden" name="entryId" value={p.id} />
                        <EntryFields formation={collection.formation} slot={p.slot} priority={p.priority} notes={p.notes} />
                        <div><SubmitButton>Salvar</SubmitButton></div>
                      </ActionForm>
                      <ActionForm action={removeCollectionPlayer}>
                        <input type="hidden" name="collectionId" value={collection.id} /><input type="hidden" name="entryId" value={p.id} />
                        <div><SubmitButton variant="danger">Remover atleta</SubmitButton></div>
                      </ActionForm>
                    </details>
                  </td>}
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </section>
      {canWrite && <>
        <section className="card no-print" id="adicionar">
          <h2>{validSlot ? `Adicionar em ${validSlot.name.toLowerCase()}` : "Adicionar da base"}</h2>
          <form method="get" action={`${base}#adicionar`} className="sc-filters">
            <input type="hidden" name="id" value={collection.id} />
            {validSlot && <input type="hidden" name="posicao" value={validSlot.id} />}
            <label>Nome ou clube<input name="q" required minLength={2} maxLength={100} defaultValue={q} /></label>
            <button type="submit" className="btn">Buscar</button>
          </form>
          {candidates.length ? <ActionForm action={saveCollectionPlayer}>
            <input type="hidden" name="collectionId" value={collection.id} />
            <label>Atleta
              <select name="playerId" defaultValue={linked && !inCollection.has(linked.playerKey) ? linked.id : ""} required>
                <option value="" disabled>Selecione</option>
                {candidates.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.team} · {p.positions} · {p.league} {p.season}</option>)}
              </select>
            </label>
            <EntryFields formation={collection.formation} slot={validSlot?.id} priority={validSlot ? (bySlot.get(validSlot.id)?.length ?? 0) + 1 : 1} />
            <div><SubmitButton>Adicionar</SubmitButton></div>
          </ActionForm> : q && <p className="small muted">Nenhum atleta disponível para essa busca.</p>}
        </section>
        <section className="card no-print">
          <details>
            <summary>Configurações</summary>
            <ActionForm action={saveCollection}>
              <input type="hidden" name="kind" value={collection.kind} /><input type="hidden" name="id" value={collection.id} />
              <label>Nome<input name="name" required minLength={2} maxLength={100} defaultValue={collection.name} /></label>
              <label>Observações<textarea name="notes" maxLength={2000} rows={2} defaultValue={collection.notes} /></label>
              <div><SubmitButton>Salvar</SubmitButton></div>
            </ActionForm>
            <ActionForm action={deleteCollection}>
              <input type="hidden" name="id" value={collection.id} /><input type="hidden" name="kind" value={collection.kind} />
              <label style={{ flexDirection: "row", alignItems: "center" }}><input type="checkbox" name="confirm" value="yes" required /> Confirmo a exclusão</label>
              <div><SubmitButton variant="danger">Excluir</SubmitButton></div>
            </ActionForm>
          </details>
        </section>
      </>}
    </article>
  );
}

function EntryFields({ formation, slot, priority, notes }: { formation: ShadowFormation | null; slot?: string | null; priority: number; notes?: string }) {
  return (
    <>
      <div className="form-row">
        {formation && <label>Posição no campo
          <select name="slot" defaultValue={slot ?? ""} required>
            <option value="" disabled>Selecione</option>
            {SHADOW_SLOTS[formation].map((s) => <option key={s.id} value={s.id}>{s.id} · {s.name}</option>)}
          </select>
        </label>}
        <label>Prioridade (1 é a maior)<input name="priority" type="number" min={1} max={99} defaultValue={Math.min(99, priority)} required /></label>
      </div>
      <label>Nota<textarea name="notes" maxLength={1500} rows={2} defaultValue={notes} /></label>
    </>
  );
}
