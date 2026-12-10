"use client";
import { useActionState } from "react";
import { criarUsuarioAction, novaSenhaAction } from "@/server/actions/usuarios";

function Senha({ email, senha }: { email?: string; senha?: string }) {
  if (!senha) return null;
  return (
    <div className="alert alert-info stack" style={{ gap: 6 }}>
      <span>Senha provisória de <b>{email}</b>. Ela aparece só agora; no primeiro acesso a pessoa troca.</span>
      <span className="secret">{senha}</span>
    </div>
  );
}

export function NovoUsuario() {
  const [e, acao, pend] = useActionState(criarUsuarioAction, null);
  return (
    <form action={acao} className="card stack">
      <h2>Novo usuário</h2>
      {e?.erro && <p className="alert alert-error">{e.erro}</p>}
      <Senha email={e?.email} senha={e?.senha} />
      <div className="form-row">
        <label>Nome<input name="nome" required /></label>
        <label>E-mail<input name="email" type="email" required /></label>
        <label>Perfil
          <select name="perfil" defaultValue="presidencia">
            <option value="presidencia">Presidência (lança em tudo)</option>
            <option value="financeiro">Financeiro (só o financeiro)</option>
            <option value="executivo">Executivo de futebol (elenco, scouting e futebol; vê a disponibilidade, não o prontuário)</option>
            <option value="saude">Saúde: departamento médico (prontuário, disponibilidade, materiais)</option>
            <option value="comissao">Comissão técnica (equipes em que está: elenco, programação, disponibilidade e carga)</option>
            <option value="compras">Compras (requisições, necessidades de compra e fornecedores)</option>
            <option value="almoxarifado">Almoxarifado (estoque, entregas e entradas)</option>
            <option value="juridico">Jurídico (minutas, revisão e contratos)</option>
            <option value="comercial">Comercial e marketing (patrocínios)</option>
            <option value="nutricao">Nutrição (cardápios, acompanhamento e suplementação)</option>
            <option value="cozinha">Cozinha e refeitório (operação, sem dados individuais)</option>
            <option value="fisiologia">Fisiologia e preparação física (GPS, bem-estar, maturação; sem prontuário)</option>
            <option value="rh">Recursos humanos (colaboradores, documentos e escalas)</option>
            <option value="alojamento">Alojamento (quartos e ocupação)</option>
            <option value="comunicacao">Comunicação (calendário, pautas e publicações)</option>
            <option value="administrativo">Administrativo (patrimônio e alojamento)</option>
            <option value="admin">Administrador (tudo, inclusive usuários)</option>
          </select>
        </label>
      </div>
      <div><button className="btn" disabled={pend}>Criar e gerar senha</button></div>
    </form>
  );
}

export function NovaSenha({ id }: { id: string }) {
  const [e, acao, pend] = useActionState(novaSenhaAction, null);
  return (
    <form action={acao} className="stack" style={{ gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-ghost btn-sm" disabled={pend}>Gerar nova senha</button>
      {e?.erro && <span className="small neg">{e.erro}</span>}
      <Senha email={e?.email} senha={e?.senha} />
    </form>
  );
}
