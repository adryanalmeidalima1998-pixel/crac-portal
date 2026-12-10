"use client";
import { useActionState } from "react";
import { criarItemAction, movimentarAction, salvarAlcadaAction, type Estado } from "@/server/actions/compras";
import { salvarParametrosAction } from "@/server/actions/pedidos";

function Retorno({ estado }: { estado: Estado }) {
  if (estado?.erro) return <p className="alert alert-error" role="alert">{estado.erro}</p>;
  if (estado?.ok) return <p className="alert alert-success" role="status">{estado.ok}</p>;
  return null;
}

export function NovoItem() {
  const [estado, acao, pendente] = useActionState(criarItemAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <div className="form-row">
        <label>Código<input name="codigo" required maxLength={30} placeholder="Ex.: MAT-BOLA-5" style={{ textTransform: "uppercase" }} /></label>
        <label>Descrição<input name="descricao" required maxLength={160} /></label>
        <label>Unidade<input name="unidade" required maxLength={10} defaultValue="un" /></label>
        <label>Categoria<input name="categoria" maxLength={60} placeholder="Material esportivo, DM, rouparia..." /></label>
        <label>Uso<select name="uso"><option value="consumo">Consumo</option><option value="emprestimo">Empréstimo</option></select></label>
        <label>Estoque mínimo<input name="estoque_minimo" inputMode="decimal" defaultValue="0" /></label>
        <label>Custo de referência (R$)<input name="custo_referencia" inputMode="decimal" placeholder="Opcional" /></label>
      </div>
      <div className="toolbar">
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="controla_lote" /> Exige lote na entrada e na baixa</label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="controla_validade" /> Exige validade na entrada</label>
      </div>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : "Cadastrar item"}</button></div>
    </form>
  );
}

export function NovoMovimento({ itens, locais, chave, hoje }: { itens: { id: string; nome: string }[]; locais: { id: string; nome: string }[]; chave: string; hoje: string }) {
  const [estado, acao, pendente] = useActionState(movimentarAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="chave_envio" value={chave} />
      <div className="form-row">
        <label>Item<select name="item_id" required defaultValue=""><option value="" disabled>Escolha</option>{itens.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></label>
        <label>Local<select name="local_id" required defaultValue={locais[0]?.id}>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label>Tipo
          <select name="tipo" defaultValue="entrada">
            <option value="entrada">Entrada</option><option value="ajuste_entrada">Ajuste de inventário (+)</option><option value="ajuste_saida">Ajuste de inventário (-)</option>
          </select>
        </label>
        <label>Origem
          <select name="origem_tipo" defaultValue="saldo_inicial"><option value="saldo_inicial">Saldo inicial</option><option value="inventario">Inventário</option><option value="avulso">Avulso (doação, devolução)</option></select>
        </label>
      </div>
      <div className="form-row">
        <label>Quantidade<input name="quantidade" required inputMode="decimal" /></label>
        <label>Custo unitário (R$)<input name="custo_unitario" inputMode="decimal" placeholder="Opcional" /></label>
        <label>Data<input type="date" name="data_movimento" required defaultValue={hoje} /></label>
        <label>Observação<input name="observacao" maxLength={500} /></label>
      </div>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Registrando..." : "Registrar movimento"}</button></div>
    </form>
  );
}

type Alc = { id?: string; nome?: string; perfil?: string | null; usuario_id?: string | null; valor_maximo?: number | null; centro_custo_id?: string | null; ativo?: boolean; documentos?: string[] };
export function AlcadaForm({ a, perfis, usuarios, centros }: { a: Alc | null; perfis: [string, string][]; usuarios: { id: string; nome: string }[]; centros: { id: string; nome: string }[] }) {
  const [estado, acao, pendente] = useActionState(salvarAlcadaAction, null);
  const quem = a?.perfil ? `perfil:${a.perfil}` : a?.usuario_id ? `usuario:${a.usuario_id}` : "";
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={a?.id ?? ""} />
      <div className="form-row">
        <label>Nome<input name="nome" required maxLength={80} defaultValue={a?.nome ?? ""} /></label>
        <label>Quem aprova
          <select name="quem" required defaultValue={quem}>
            <option value="" disabled>Escolha</option>
            <optgroup label="Perfil">{perfis.map(([k, v]) => <option key={k} value={`perfil:${k}`}>{v}</option>)}</optgroup>
            <optgroup label="Usuário">{usuarios.map((u) => <option key={u.id} value={`usuario:${u.id}`}>{u.nome}</option>)}</optgroup>
          </select>
        </label>
        <label>Teto (R$)<input name="valor_maximo" inputMode="decimal" placeholder="Vazio = sem limite" defaultValue={a?.valor_maximo != null ? String(a.valor_maximo).replace(".", ",") : ""} /></label>
        <label>Centro de custo<select name="centro_custo_id" defaultValue={a?.centro_custo_id ?? ""}><option value="">Todos</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      </div>
      <div className="toolbar">
        <span className="small">Vale para:</span>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="documentos" value="requisicao" defaultChecked={!a || (a.documentos ?? []).includes("requisicao")} /> Requisições</label>
        <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="documentos" value="pedido" defaultChecked={!a || (a.documentos ?? []).includes("pedido")} /> Pedidos de compra</label>
        {a?.id && <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="ativo" defaultChecked={a.ativo} /> Ativa</label>}
      </div>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : a?.id ? "Salvar alçada" : "Criar alçada"}</button></div>
    </form>
  );
}

const brv = (v: number | null) => (v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export function RegrasCompraForm({ r, naturezas, natureza }: { r: { cotacoes_minimas: number; cotacao_a_partir_de: number; pedido_direto_permitido: boolean; pedido_direto_limite: number | null };
  naturezas: { id: string; nome: string }[]; natureza: string | null }) {
  const [estado, acao, pendente] = useActionState(salvarParametrosAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <div className="form-row">
        <label>Cotações mínimas<input name="cotacoes_minimas" type="number" min={0} max={10} defaultValue={r.cotacoes_minimas} /></label>
        <label>Exigir cotação a partir de (R$)<input name="cotacao_a_partir_de" inputMode="decimal" defaultValue={brv(r.cotacao_a_partir_de)} /></label>
        <label>Natureza financeira padrão das compras
          <select name="natureza_padrao_id" defaultValue={natureza ?? ""}><option value="">Definir depois</option>{naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}</select>
        </label>
        <label>Pedido direto até (R$)<input name="pedido_direto_limite" inputMode="decimal" placeholder="Vazio = sem limite" defaultValue={brv(r.pedido_direto_limite)} /></label>
      </div>
      <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="pedido_direto_permitido" defaultChecked={r.pedido_direto_permitido} /> Permitir pedido direto (sem requisição), sempre com justificativa</label>
      <p className="small muted">Com 0 cotações mínimas, a cotação fica opcional. Quando houver cotações, uma precisa ser a escolhida, do fornecedor do pedido; escolher uma proposta mais cara exige justificativa.</p>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : "Salvar regras"}</button></div>
    </form>
  );
}
