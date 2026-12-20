"use client";
import { useActionState } from "react";
import { salvarParceiroAction, importarContrapartesAction } from "@/server/actions/cadastros";

const PAPEIS = [
  ["fornecedor", "Fornecedor"], ["cliente", "Cliente"], ["patrocinador", "Patrocinador"], ["atleta", "Atleta"],
  ["funcionario", "Funcionário"], ["locatario", "Locatário"], ["outro", "Outro"],
] as const;

type P = {
  id?: string; tipo_pessoa?: string; nome?: string; nome_fantasia?: string | null; documento?: string | null; papeis?: string[];
  email?: string | null; telefone?: string | null; cidade?: string | null; uf?: string | null; observacoes?: string | null; ativo?: boolean;
};

export function ParceiroForm({ p, voltar }: { p: P | null; voltar: string }) {
  const [estado, acao, pendente] = useActionState(salvarParceiroAction, null);
  return (
    <form action={acao} className="card stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={p?.id ?? ""} />
      <input type="hidden" name="voltar" value={voltar} />
      <div className="form-row">
        <label>Tipo de pessoa
          <select name="tipo_pessoa" defaultValue={p?.tipo_pessoa ?? "PJ"}><option value="PJ">Pessoa jurídica</option><option value="PF">Pessoa física</option></select>
        </label>
        <label>CPF / CNPJ<input name="documento" inputMode="text" autoCapitalize="characters" maxLength={18} defaultValue={p?.documento ?? ""} placeholder="CPF ou CNPJ, inclusive alfanumérico" /></label>
      </div>
      <div className="form-row">
        <label>Nome / razão social<input name="nome" required minLength={2} maxLength={160} defaultValue={p?.nome ?? ""} /></label>
        <label>Nome fantasia<input name="nome_fantasia" maxLength={160} defaultValue={p?.nome_fantasia ?? ""} /></label>
      </div>
      <fieldset className="toolbar" style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 10 }}>
        <legend className="small muted">Papéis com o clube</legend>
        {PAPEIS.map(([id, nome]) => (
          <label key={id} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <input type="checkbox" name="papeis" value={id} defaultChecked={p?.papeis?.includes(id) ?? id === "fornecedor"} /> {nome}
          </label>
        ))}
      </fieldset>
      <div className="form-row">
        <label>E-mail<input name="email" type="email" maxLength={160} defaultValue={p?.email ?? ""} /></label>
        <label>Telefone<input name="telefone" maxLength={40} defaultValue={p?.telefone ?? ""} /></label>
        <label>Cidade<input name="cidade" maxLength={80} defaultValue={p?.cidade ?? ""} /></label>
        <label>UF<input name="uf" maxLength={2} defaultValue={p?.uf ?? ""} style={{ textTransform: "uppercase" }} /></label>
      </div>
      <label>Observações<textarea name="observacoes" rows={2} maxLength={2000} defaultValue={p?.observacoes ?? ""} /></label>
      {p?.id && <label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><input type="checkbox" name="ativo" defaultChecked={p.ativo} /> Ativo</label>}
      <div className="toolbar">
        <button className="btn" disabled={pendente}>{pendente ? "Salvando..." : "Salvar parceiro"}</button>
        <a className="btn btn-ghost" href={voltar.startsWith("/financeiro/") ? voltar : "/financeiro/parceiros"}>Cancelar</a>
      </div>
    </form>
  );
}

export function ImportarContrapartes() {
  const [estado, acao, pendente] = useActionState(importarContrapartesAction, null);
  return (
    <form action={acao} className="toolbar">
      <button className="btn btn-ghost btn-sm" disabled={pendente}>{pendente ? "Trazendo..." : "Trazer contrapartes dos lançamentos"}</button>
      {estado?.ok && <span className="small pos">{estado.ok}</span>}
      {estado?.erro && <span className="small neg">{estado.erro}</span>}
    </form>
  );
}
