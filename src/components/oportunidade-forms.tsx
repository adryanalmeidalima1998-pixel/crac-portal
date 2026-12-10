"use client";
import { useActionState, type ReactNode } from "react";
import { acaoOportunidadeAction, salvarOportunidadeAction } from "@/server/actions/comercial";

/** Formulário de uma ação da oportunidade; os campos vêm como children. */
export function FormAcao({ id, acao, rotulo, children, perigo, inline, extra }: { id: string; acao: string; rotulo: string; children?: ReactNode; perigo?: boolean; inline?: boolean; extra?: Record<string, string> }) {
  const [estado, act, pendente] = useActionState(acaoOportunidadeAction, null);
  return (
    <form action={act} className={inline ? "toolbar" : "stack"}>
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="acao" value={acao} />
      {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div className={inline ? undefined : "toolbar"}><button className={`btn btn-sm ${perigo ? "btn-danger" : inline ? "btn-ghost" : ""}`} disabled={pendente}>{pendente ? "..." : rotulo}</button></div>
    </form>
  );
}

type Op = { id: string; nome: string };
export function OportunidadeForm({ o, parceiros, usuarios, temporada }: {
  o: { id: string; parceiro_id: string; temporada: number; cota: string | null; valor: number | null; contato_nome: string | null; contato_email: string | null; contato_telefone: string | null;
    responsavel_id: string | null; proximo_passo: string | null; data_retorno: string | null; observacoes: string | null } | null;
  parceiros: Op[]; usuarios: Op[]; temporada: number;
}) {
  const [estado, act, pendente] = useActionState(salvarOportunidadeAction, null);
  return (
    <form action={act} className="stack">
      {estado?.erro && <p className="alert alert-error" role="alert">{estado.erro}</p>}
      <input type="hidden" name="id" value={o?.id ?? ""} />
      <div className="form-row">
        <label style={{ gridColumn: "span 2" }}>Patrocinador (cadastro de parceiros)
          <select name="parceiro_id" required defaultValue={o?.parceiro_id ?? ""} disabled={!!o}>{[<option key="" value="" disabled>Escolha</option>, ...parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)]}</select>
          {o && <input type="hidden" name="parceiro_id" value={o.parceiro_id} />}
        </label>
        <label>Cota<input name="cota" maxLength={80} defaultValue={o?.cota ?? ""} placeholder="Master, Ouro..." /></label>
        <label>Temporada<input name="temporada" inputMode="numeric" required defaultValue={o?.temporada ?? temporada} /></label>
      </div>
      <div className="form-row">
        <label>Valor (R$)<input name="valor" inputMode="decimal" defaultValue={o?.valor != null ? o.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : ""} /></label>
        <label>Contato<input name="contato_nome" maxLength={120} defaultValue={o?.contato_nome ?? ""} /></label>
        <label>E-mail<input name="contato_email" type="email" maxLength={160} defaultValue={o?.contato_email ?? ""} /></label>
        <label>Telefone<input name="contato_telefone" maxLength={40} defaultValue={o?.contato_telefone ?? ""} /></label>
      </div>
      <div className="form-row">
        <label>Responsável<select name="responsavel_id" defaultValue={o?.responsavel_id ?? ""}><option value="">Eu</option>{usuarios.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
        <label style={{ gridColumn: "span 2" }}>Próximo passo<input name="proximo_passo" maxLength={500} defaultValue={o?.proximo_passo ?? ""} /></label>
        <label>Data de retorno<input type="date" name="data_retorno" defaultValue={o?.data_retorno ?? ""} /></label>
      </div>
      <label>Observações<textarea name="observacoes" rows={2} maxLength={4000} defaultValue={o?.observacoes ?? ""} /></label>
      <div className="toolbar"><button className="btn" disabled={pendente}>{pendente ? "Salvando..." : o ? "Salvar alterações" : "Criar oportunidade"}</button></div>
    </form>
  );
}
