"use client";
import { useActionState, useState } from "react";
import { baixaAction, entradaAvulsaAction, estornoMovimentoAction, estornoRecebimentoAction, type Estado } from "@/server/actions/estoque";
import { DESTINOS, MOTIVOS_BAIXA, ORIGENS_AVULSAS } from "@/lib/estoque/regras";

type Item = { id: string; codigo: string; descricao: string; unidade: string; controla_lote: boolean; controla_validade: boolean };
type Op = { id: string; nome: string };
type Saldo = { item_id: string; local_id: string; disponivel: number };
const qbr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

function Erro({ estado }: { estado: Estado }) {
  return estado?.erro ? <p className="alert alert-error" role="alert">{estado.erro}</p> : null;
}

/** Entrada sem pedido: doação, devolução, inventário ou saldo inicial. Não gera obrigação financeira. */
export function EntradaAvulsaForm({ itens, locais, chave, hoje, inicial }: { itens: Item[]; locais: Op[]; chave: string; hoje: string; inicial?: { item_id?: string; local_id?: string } }) {
  const [estado, acao, pendente] = useActionState(entradaAvulsaAction, null);
  const [itemId, setItem] = useState(inicial?.item_id ?? "");
  const it = itens.find((i) => i.id === itemId);
  return (
    <form action={acao} className="stack">
      <Erro estado={estado} />
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Item
          <select name="item_id" required value={itemId} onChange={(e) => setItem(e.target.value)}>
            <option value="" disabled>Escolha</option>
            {itens.map((i) => <option key={i.id} value={i.id}>{i.codigo} · {i.descricao}</option>)}
          </select>
        </label>
        <label>Local<select name="local_id" required defaultValue={inicial?.local_id ?? locais[0]?.id}>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label>Origem
          <select name="origem_tipo" required defaultValue="doacao">{Object.entries(ORIGENS_AVULSAS).filter(([k]) => k !== "inventario").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
      </div>
      <div className="form-row">
        <label>Quantidade{it ? ` (${it.unidade})` : ""}<input name="quantidade" required inputMode="decimal" /></label>
        <label>Lote{it?.controla_lote ? " *" : ""}<input name="lote" maxLength={40} required={!!it?.controla_lote} /></label>
        <label>Validade{it?.controla_validade ? " *" : ""}<input type="date" name="validade" min={hoje} required={!!it?.controla_validade} /></label>
        <label>Data<input type="date" name="data_movimento" required defaultValue={hoje} max={hoje} /></label>
      </div>
      <div className="form-row">
        <label>Documento de referência<input name="documento_ref" maxLength={120} placeholder="Termo de doação, nota de devolução..." /></label>
        <label>Custo unitário (R$)<input name="custo_unitario" inputMode="decimal" placeholder="Opcional" /></label>
        <label style={{ gridColumn: "span 2" }}>Observação<input name="observacao" maxLength={500} /></label>
      </div>
      <p className="small muted">Entrada avulsa só movimenta o estoque: não cria conta a pagar. Compra com nota entra pelo pedido.</p>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Registrando..." : "Registrar entrada"}</button></div>
    </form>
  );
}

/** Baixa com motivo e destino. O disponível mostrado é informativo: o servidor confere de novo, travando o saldo. */
export function BaixaForm({ itens, locais, centros, requisicoes, saldos, chave, hoje, inicial }: {
  itens: Item[]; locais: Op[]; centros: Op[]; requisicoes: { id: string; numero: string; solicitante: string }[]; saldos: Saldo[]; chave: string; hoje: string;
  inicial?: { item_id?: string; local_id?: string };
}) {
  const [estado, acao, pendente] = useActionState(baixaAction, null);
  const [itemId, setItem] = useState(inicial?.item_id ?? "");
  const [localId, setLocal] = useState(inicial?.local_id ?? locais[0]?.id ?? "");
  const [destino, setDestino] = useState<keyof typeof DESTINOS>("setor");
  const it = itens.find((i) => i.id === itemId);
  const disp = saldos.find((s) => s.item_id === itemId && s.local_id === localId)?.disponivel ?? 0;
  const comSaldo = new Set(saldos.filter((s) => s.disponivel > 0).map((s) => s.item_id));
  return (
    <form action={acao} className="stack">
      <Erro estado={estado} />
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Item
          <select name="item_id" required value={itemId} onChange={(e) => setItem(e.target.value)}>
            <option value="" disabled>Escolha</option>
            {itens.filter((i) => comSaldo.has(i.id) || i.id === itemId).map((i) => <option key={i.id} value={i.id}>{i.codigo} · {i.descricao}</option>)}
          </select>
        </label>
        <label>Local<select name="local_id" required value={localId} onChange={(e) => setLocal(e.target.value)}>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label>Quantidade{it ? ` (${it.unidade})` : ""}<input name="quantidade" required inputMode="decimal" /></label>
      </div>
      {it && <p className={`small ${disp > 0 ? "muted" : "neg"}`}>Disponível agora em {locais.find((l) => l.id === localId)?.nome}: <strong>{qbr(disp)} {it.unidade}</strong> (reservas para requisições já descontadas).</p>}
      <div className="form-row">
        <label>Motivo<select name="motivo" required defaultValue="consumo">{Object.entries(MOTIVOS_BAIXA).filter(([k]) => k !== "ajuste").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Destino
          <select name="destino_tipo" value={destino} onChange={(e) => setDestino(e.target.value as keyof typeof DESTINOS)}>
            {Object.entries(DESTINOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {destino === "setor" && (
          <label>Setor<select name="destino_centro_custo_id" required defaultValue=""><option value="" disabled>Escolha</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        )}
        {destino === "requisicao" && (
          <label>Requisição<select name="destino_requisicao_id" required defaultValue=""><option value="" disabled>Escolha</option>
            {requisicoes.map((r) => <option key={r.id} value={r.id}>{r.numero} · {r.solicitante}</option>)}</select></label>
        )}
        <label>{destino === "dispensacao" ? "Atleta ou paciente" : destino === "outro" ? "Para quem / onde" : "Quem recebeu (opcional)"}
          <input name="destino_descricao" maxLength={200} required={destino === "dispensacao" || destino === "outro"} />
        </label>
      </div>
      <div className="form-row">
        <label>Lote{it?.controla_lote ? " *" : ""}<input name="lote" maxLength={40} required={!!it?.controla_lote} /></label>
        <label>Documento de referência<input name="documento_ref" maxLength={120} placeholder="Ficha de dispensação, ordem interna..." /></label>
        <label>Data<input type="date" name="data_movimento" required defaultValue={hoje} max={hoje} /></label>
        <label>Observação<input name="observacao" maxLength={500} /></label>
      </div>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Baixando..." : "Dar baixa"}</button></div>
    </form>
  );
}

export function EstornoMovimento({ id, chave }: { id: string; chave: string }) {
  const [estado, acao, pendente] = useActionState(estornoMovimentoAction, null);
  return (
    <form action={acao} className="stack">
      <Erro estado={estado} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="chave" value={chave} />
      <label>Motivo do estorno<textarea name="motivo" rows={2} required minLength={5} maxLength={500} /></label>
      <div className="toolbar"><button className="btn btn-danger btn-sm" disabled={pendente}>{pendente ? "Estornando..." : "Confirmar estorno"}</button></div>
      <p className="small muted">O estorno grava o movimento oposto, ligado a este. Nada é apagado.</p>
    </form>
  );
}

export function EstornoRecebimento({ id, pedidoId }: { id: string; pedidoId: string }) {
  const [estado, acao, pendente] = useActionState(estornoRecebimentoAction, null);
  return (
    <form action={acao} className="stack">
      <Erro estado={estado} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="pedido_id" value={pedidoId} />
      <label>Motivo<textarea name="motivo" rows={2} required minLength={5} maxLength={500} /></label>
      <div className="toolbar"><button className="btn btn-danger btn-sm" disabled={pendente}>{pendente ? "Estornando..." : "Estornar recebimento"}</button></div>
      <p className="small muted">Volta o estoque (se o saldo ainda estiver lá) e o recebido do pedido. Se nenhuma outra entrega usa a nota, o título é cancelado (bloqueado se já houve pagamento).</p>
    </form>
  );
}
