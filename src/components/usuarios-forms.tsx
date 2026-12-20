"use client";
import { matrizAcesso, type Perfil } from "@/lib/permissoes";
import { revisarUsuario } from "@/server/actions/usuarios";
import { useState, useActionState } from "react";
import { criarUsuarioAction, novaSenhaAction } from "@/server/actions/usuarios";

function Senha({ email, senha }: { email?: string; senha?: string }) {
  if (!senha) return null;
  return (
    <div className="alert alert-info stack" style={{ gap: 6 }}>
      <span>
        Senha provisória de <b>{email}</b>. Ela aparece só agora; no primeiro
        acesso a pessoa troca.
      </span>
      <span className="secret">{senha}</span>
    </div>
  );
}

type Opcao = { id: string; nome: string };
export function NovoUsuario({
  entidades,
  perfis,
}: {
  entidades: Opcao[];
  perfis: Partial<Record<Perfil, string>>;
}) {
  const [perfil, P] = useState<Perfil | "">("");
  const [e, acao, pend] = useActionState(criarUsuarioAction, null);
  return (
    <form action={acao} className="card stack">
      <h2>Novo usuário</h2>
      {e?.erro && <p className="alert alert-error">{e.erro}</p>}
      <Senha email={e?.email} senha={e?.senha} />
      <div className="form-row">
        <label>
          Nome
          <input name="nome" required />
        </label>
        <label>
          E-mail
          <input name="email" type="email" required />
        </label>
        <label>
          Entidade inicial
          <select required name="entidade" defaultValue="">
            <option value="">Selecionar</option>
            {entidades.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        </label>
        <label>
          Perfil
          <select
            name="perfil"
            required
            value={perfil}
            onChange={(e) => P(e.target.value as Perfil)}
          >
            <option value="">Selecionar função</option>
            {Object.entries(perfis).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {perfil && <Resumo perfil={perfil} />}
      </div>
      <div>
        <button className="btn" disabled={pend}>
          Criar e gerar senha
        </button>
      </div>
    </form>
  );
}

export function NovaSenha({ id }: { id: string }) {
  const [e, acao, pend] = useActionState(novaSenhaAction, null);
  return (
    <form action={acao} className="stack" style={{ gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-ghost btn-sm" disabled={pend}>
        Gerar nova senha
      </button>
      {e?.erro && <span className="small neg">{e.erro}</span>}
      <Senha email={e?.email} senha={e?.senha} />
    </form>
  );
}

function Resumo({ perfil }: { perfil: Perfil }) {
  return (
    <p className="small">
      {(
        {
          vice: "Relatórios mensais e mensagens à Presidência.",
          tesouraria:
            "Relatórios mensais e questões do conselho. Sem baixa bancária.",
          auxiliar: "Protocolo individual. Sem consultas consolidadas.",
          supervisor: "Tarefas e urgências operacionais de até R$ 150.",
          pagamentos: "Triagem de despesas. Sem execução bancária.",
        } as Record<string, string>
      )[perfil] ||
        (perfil === "fisioterapia"
          ? "Apenas atendimentos das equipes vinculadas. Configure as equipes após criar a conta."
          : perfil === "admin"
            ? "Administrador global, inclusive usuários e prontuários."
            : Object.entries(matrizAcesso()[perfil])
                .map(([area, n]) => area + " · " + n)
                .join(" / "))}{" "}
      As alçadas dependem das designações vigentes.
    </p>
  );
}
export function RevisarUsuario({
  id,
  atual,
  perfis,
  equipes,
}: {
  id: string;
  atual: Perfil;
  perfis: Partial<Record<Perfil, string>>;
  equipes: (Opcao & { vinculada: boolean })[];
}) {
  const [p, P] = useState(atual),
    [msg, act, busy] = useActionState(revisarUsuario, "");
  return (
    <details>
      <summary>Revisar acesso</summary>
      <form className="stack" action={act}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="anterior" value={atual} />
        <select
          aria-label="Novo perfil"
          name="perfil"
          value={p}
          onChange={(e) => P(e.target.value as Perfil)}
        >
          {Object.entries(perfis).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Resumo perfil={p} />
        {p === "fisioterapia" &&
          equipes.map((q) => (
            <label key={q.id}>
              <input
                type="checkbox"
                defaultChecked={q.vinculada}
                name="equipe"
                value={q.id}
              />{" "}
              {q.nome}
            </label>
          ))}
        <label>
          Motivo
          <input required minLength={4} maxLength={200} name="motivo" />
        </label>
        <button disabled={busy} className="btn btn-sm">
          Salvar e encerrar sessões
        </button>
        <span role="status">{msg}</span>
      </form>
    </details>
  );
}
