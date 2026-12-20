"use server";
import { rotinaDisponivel } from "@/server/esquema-rotina";
import { redirect } from "next/navigation";
import { z } from "zod";
import { exigirSessaoIndividual } from "@/server/auth";
import { transaction } from "@/server/db";
import { classes, despachos, registro, abreRotina } from "@/lib/rotina";
import { centavos } from "@/lib/previsao";
export async function acao(f: FormData) {
  const u = await exigirSessaoIndividual();
  const v = (k: string) => String(f.get(k) || "").trim();
  const entidade = v("entidade");
  const id = v("id");
  if (
    u.trocar_senha ||
    !abreRotina(u.perfil) ||
    !z.uuid().safeParse(entidade).success ||
    !z.uuid().safeParse(id).success ||
    !(await rotinaDisponivel())
  )
    redirect("/rotina?erro=1");
  const ok = await transaction(async (c) => {
    const valida = await c.query(
      "SELECT 1 FROM usuarios u JOIN usuario_entidades ue ON u.id=ue.usuario_id JOIN entidades e ON e.id=ue.entidade_id WHERE u.id=$1 AND u.ativo AND NOT u.trocar_senha AND u.perfil=$2 AND e.id=$3 AND e.ativa FOR SHARE",
      [u.id, u.perfil, entidade],
    );
    if (!valida.rowCount) return false;
    if (!v("etapa")) {
      const x = registro.safeParse({
        id,
        entidade,
        classe: v("classe"),
        assunto: v("assunto"),
        referencia: v("referencia"),
        centavos: centavos(v("valor")),
        prazo: v("prazo") || null,
      });
      if (!x.success || !classes(u.perfil).includes(x.data.classe))
        return false;
      const a = x.data;
      if (
        !(
          await c.query(
            "INSERT INTO rotina_protocolos (id,entidade,autor,classe,assunto,referencia,centavos,prazo) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING",
            [
              id,
              entidade,
              u.id,
              a.classe,
              a.assunto,
              a.referencia,
              a.centavos,
              a.prazo,
            ],
          )
        ).rowCount
      )
        return false;
    } else {
      const p = (
        await c.query(
          "SELECT * FROM rotina_protocolos WHERE id=$1 AND entidade=$2 FOR UPDATE",
          [id, entidade],
        )
      ).rows[0];
      if (!p || v("obs").length < 3 || v("obs").length > 400) return false;
      const etapas = (
        await c.query("SELECT etapa FROM rotina_despachos WHERE protocolo=$1", [
          id,
        ])
      ).rows.map((r) => r.etapa);
      if (
        !despachos(u.perfil, p.classe, p.autor === u.id, etapas).includes(
          v("etapa"),
        )
      )
        return false;
      await c.query(
        "INSERT INTO rotina_despachos(protocolo,etapa,autor,observacao) VALUES($1,$2,$3,$4)",
        [id, v("etapa"), u.id, v("obs")],
      );
    }
    await c.query(
      "INSERT INTO auditoria(usuario_id,acao,alvo,detalhes) VALUES($1,$2,$3,$4)",
      [
        u.id,
        "rotina." + (v("etapa") || "abrir"),
        id,
        JSON.stringify({ entidade }),
      ],
    );
    return true;
  });
  redirect("/rotina?entidade=" + entidade + (ok ? "&ok=1" : "&erro=1"));
}
