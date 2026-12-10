"use client";
import { useActionState } from "react";
import { resolverPendenciaAction, salvarCentroAction, salvarEntidadeAction, salvarNaturezaAction, type Estado } from "@/server/actions/cadastros";

function Retorno({ estado }: { estado: Estado }) {
  if (estado?.erro) return <p className="alert alert-error" role="alert">{estado.erro}</p>;
  if (estado?.ok) return <p className="alert alert-success" role="status">{estado.ok}</p>;
  return null;
}

export function ResolverPendencia({ chave }: { chave: string }) {
  const [estado, acao, pendente] = useActionState(resolverPendenciaAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="chave" value={chave} />
      <label>Decisão tomada<textarea name="resolucao" rows={2} required minLength={5} maxLength={1000} placeholder="O que foi decidido, por quem e quando" /></label>
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : "Registrar decisão"}</button></div>
    </form>
  );
}

type Ent = { id?: string; nome?: string; nome_curto?: string; tipo?: string; cnpj?: string | null; observacoes?: string | null; ativa?: boolean };
export function EntidadeForm({ e }: { e: Ent | null }) {
  const [estado, acao, pendente] = useActionState(salvarEntidadeAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={e?.id ?? ""} />
      <div className="form-row">
        <label>Nome<input name="nome" required maxLength={120} defaultValue={e?.nome ?? ""} /></label>
        <label>Sigla<input name="nome_curto" required maxLength={30} defaultValue={e?.nome_curto ?? ""} /></label>
        <label>Tipo<select name="tipo" defaultValue={e?.tipo ?? "outra"}><option value="clube">Clube</option><option value="propriedades">Propriedades</option><option value="outra">Outra</option></select></label>
        <label>CNPJ<input name="cnpj" inputMode="numeric" maxLength={18} defaultValue={e?.cnpj ?? ""} placeholder="Só o número oficial" /></label>
      </div>
      <label>Observações<input name="observacoes" maxLength={1000} defaultValue={e?.observacoes ?? ""} /></label>
      {e?.id && <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="ativa" defaultChecked={e.ativa} /> Ativa</label>}
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : e?.id ? "Salvar entidade" : "Criar entidade"}</button></div>
    </form>
  );
}

type Cc = { id?: string; nome?: string; codigo?: string | null; entidade_id?: string | null; ativo?: boolean };
export function CentroForm({ c, entidades }: { c: Cc | null; entidades: { id: string; nome_curto: string }[] }) {
  const [estado, acao, pendente] = useActionState(salvarCentroAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={c?.id ?? ""} />
      <div className="form-row">
        <label>Nome<input name="nome" required maxLength={80} defaultValue={c?.nome ?? ""} /></label>
        <label>Código<input name="codigo" maxLength={20} defaultValue={c?.codigo ?? ""} /></label>
        <label>Entidade<select name="entidade_id" defaultValue={c?.entidade_id ?? ""}><option value="">Todas</option>{entidades.map((e) => <option key={e.id} value={e.id}>{e.nome_curto}</option>)}</select></label>
      </div>
      {c?.id && <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="ativo" defaultChecked={c.ativo} /> Ativo</label>}
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : c?.id ? "Salvar" : "Criar centro de custo"}</button></div>
    </form>
  );
}

type Nat = { id?: string; nome?: string; codigo?: string | null; tipo?: string; grupo?: string | null; ativo?: boolean };
export function NaturezaForm({ n }: { n: Nat | null }) {
  const [estado, acao, pendente] = useActionState(salvarNaturezaAction, null);
  return (
    <form action={acao} className="stack">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={n?.id ?? ""} />
      <div className="form-row">
        <label>Nome<input name="nome" required maxLength={80} defaultValue={n?.nome ?? ""} /></label>
        <label>Código<input name="codigo" maxLength={20} defaultValue={n?.codigo ?? ""} /></label>
        <label>Tipo<select name="tipo" defaultValue={n?.tipo ?? "despesa"} disabled={!!n?.id}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>
        {n?.id && <input type="hidden" name="tipo" value={n.tipo} />}
        <label>Grupo<input name="grupo" maxLength={80} defaultValue={n?.grupo ?? ""} /></label>
      </div>
      {n?.id && <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="ativo" defaultChecked={n.ativo} /> Ativa</label>}
      <div className="toolbar"><button className="btn btn-sm" disabled={pendente}>{pendente ? "Salvando..." : n?.id ? "Salvar" : "Criar natureza"}</button></div>
    </form>
  );
}
