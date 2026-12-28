"use server";
import { rotinaDisponivel } from "../esquema-rotina";
import { restritos } from "@/lib/permissoes";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generateTempPassword, hashPassword } from "@/lib/password";
import { exigirEdicao, registrar } from "../auth";
import { query, transaction } from "../db";

export type EstadoUsuario = {
  erro?: string;
  senha?: string;
  email?: string;
} | null;

const Novo = z.object({
  nome: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  perfil: z.enum([
    "vice",
    "tesouraria",
    "auxiliar",
    "supervisor",
    "pagamentos",
    "fisioterapia",
    "admin",
    "presidencia",
    "financeiro",
    "executivo",
    "saude",
    "comissao",
    "administrativo",
    "compras",
    "almoxarifado",
    "juridico",
    "comercial",
    "nutricao",
    "cozinha",
    "fisiologia",
  ]),
});

export async function criarUsuarioAction(
  _: EstadoUsuario,
  form: FormData,
): Promise<EstadoUsuario> {
  const u = await exigirEdicao("admin");
  const p = Novo.safeParse(Object.fromEntries(form));
  if (!p.success) return { erro: "Confira nome, e-mail e perfil." };
  if (restritos.includes(p.data.perfil) && !(await rotinaDisponivel()))
    return { erro: "Este perfil aguarda a atualização 061 do banco." };
  const senha = generateTempPassword();
  const entidade = z.uuid().safeParse(form.get("entidade"));
  if (!entidade.success) return { erro: "Escolha a entidade inicial." };
  const r = await query(
    "WITH novo AS (INSERT INTO usuarios (email, nome, senha_hash, perfil) SELECT $1,$2,$3,$4 FROM entidades WHERE id=$5 AND ativa ON CONFLICT (email) DO NOTHING RETURNING id) INSERT INTO usuario_entidades(usuario_id,entidade_id) SELECT id,$5 FROM novo RETURNING usuario_id id",
    [
      p.data.email,
      p.data.nome,
      await hashPassword(senha),
      p.data.perfil,
      entidade.data,
    ],
  );
  if (!r.length)
    return {
      erro: "Confira se o e-mail já existe ou se a entidade está inativa.",
    };
  await registrar(u.id, "usuario.criado", String(r[0].id), {
    email: p.data.email,
    perfil: p.data.perfil,
  });
  revalidatePath("/usuarios");
  return { senha, email: p.data.email };
}

export async function novaSenhaAction(
  _: EstadoUsuario,
  form: FormData,
): Promise<EstadoUsuario> {
  const u = await exigirEdicao("admin");
  const id = String(form.get("id") ?? "");
  const senha = generateTempPassword();
  const r = await query(
    "UPDATE usuarios SET senha_hash=$1, trocar_senha=true WHERE id=$2 AND senha_hash NOT LIKE 'convite1:%' RETURNING email",
    [await hashPassword(senha), id],
  );
  if (!r.length) return { erro: "Usuário não encontrado." };
  await query("DELETE FROM sessoes WHERE usuario_id=$1", [id]);
  await registrar(u.id, "usuario.nova_senha", id);
  return { senha, email: String(r[0].email) };
}

export async function ativarAction(form: FormData) {
  const u = await exigirEdicao("admin");
  const id = String(form.get("id") ?? "");
  if (id === u.id) return;
  const alterados=await query("UPDATE usuarios SET ativo = NOT ativo WHERE id=$1 AND senha_hash NOT LIKE 'convite1:%' RETURNING id", [id]);
  if(!alterados.length)return;
  await query("DELETE FROM sessoes WHERE usuario_id=$1", [id]);
  await registrar(u.id, "usuario.ativo_alterado", id);
  revalidatePath("/usuarios");
}

export async function revisarUsuario(_: string, form: FormData) {
  const u = await exigirEdicao("admin");
  const alvo = z.uuid().parse(form.get("id")),
    p = Novo.shape.perfil.parse(form.get("perfil"));
  if (restritos.includes(p) && !(await rotinaDisponivel()))
    return "Este perfil aguarda a atualização 061 do banco.";
  const motivo = String(form.get("motivo") ?? "").trim();
  const equipes =
    p === "fisioterapia" ? z.array(z.uuid()).parse(form.getAll("equipe")) : [];
  if (alvo === u.id || motivo.length < 4 || motivo.length > 200)
    return "Revise usuário e motivo.";
  if (p === "fisioterapia" && !equipes.length)
    return "Escolha ao menos uma equipe vinculada.";
  const msg = await transaction(async (c) => {
    const anterior = (
      await c.query(
        "SELECT perfil FROM usuarios WHERE id=$1 AND ativo FOR UPDATE",
        [alvo],
      )
    ).rows[0];
    if (!anterior || anterior.perfil !== form.get("anterior"))
      return "Conta alterada. Atualize a página.";
    const ok = await c.query(
      "SELECT q.id FROM fut_equipes q JOIN usuario_entidades ue ON ue.entidade_id=q.entidade_id WHERE ue.usuario_id=$1 AND q.ativa AND q.id=ANY($2::uuid[]) FOR SHARE",
      [alvo, equipes],
    );
    if (ok.rowCount !== equipes.length) return "Equipe fora da entidade.";
    await c.query("UPDATE usuarios SET perfil=$2 WHERE id=$1", [alvo, p]);
    await c.query("DELETE FROM dm_equipes_autorizadas WHERE usuario=$1", [
      alvo,
    ]);
    await c.query(
      "INSERT INTO dm_equipes_autorizadas SELECT $1,unnest($2::uuid[])",
      [alvo, equipes],
    );
    await c.query("DELETE FROM sessoes WHERE usuario_id=$1", [alvo]);
    await c.query(
      "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'usuario.revisado',$2,$3)",
      [u.id, alvo, { anterior: anterior.perfil, perfil: p, equipes, motivo }],
    );
    return "Acesso revisado. Sessões encerradas.";
  });
  revalidatePath("/usuarios");
  return msg;
}

import { lote } from "@/lib/lote-acessos";
import { randomUUID } from "node:crypto";
export async function preparar(dados: unknown) {
  const u = await exigirEdicao("admin");
  if (!(await rotinaDisponivel()))
    return "A importação aguarda a atualização 061 do banco.";
  const rows = lote.safeParse(dados);
  if (!rows.success || u.trocar_senha) throw Error("Confira o lote.");
  const n = await transaction(async (c) => {
    if (
      !(
        await c.query(
          "SELECT 1 FROM usuarios WHERE id=$1 AND ativo AND perfil='admin' AND NOT trocar_senha FOR SHARE",
          [u.id],
        )
      ).rowCount
    )
      throw Error("Acesso encerrado.");
    let n = 0;
    for (const x of rows.data) {
      const r = await c.query(
        `INSERT INTO usuarios(nome,email,perfil,senha_hash,ativo,trocar_senha)
 SELECT $1,$2,$3,$4,false,true WHERE NOT EXISTS(SELECT FROM usuarios WHERE lower(email)=$2 OR lower(trim(nome))=lower(trim($1::text))) ON CONFLICT DO NOTHING RETURNING id`,
        [x.nome, x.email, x.perfil, "pendente-" + randomUUID()],
      );
      if (r.rowCount) {
        n++;
        await c.query(
          "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,'usuario.preparado',$2,$3)",
          [u.id, String(r.rows[0].id), JSON.stringify({ perfil: x.perfil })],
        );
      }
    }
    return n;
  });
  revalidatePath("/usuarios");
  return (
    n +
    " contas preparadas. " +
    (rows.data.length - n) +
    " nomes ou e-mails já cadastrados para revisão. Nenhum acesso ativo foi alterado."
  );
}
