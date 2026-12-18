import { usuarioAtual } from "@/server/auth";
import { idsEntidades } from "@/server/entidades";
import { equipe } from "@/server/fornecedores/gestao";
import { abrir, hash } from "@/server/fornecedores/portal";
import { query } from "@/server/db";
import { z } from "zod";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const u = await usuarioAtual(),
    { id } = await params;
  if (!u || !equipe(u) || !z.string().uuid().safeParse(id).success)
    return new Response(null, { status: 404 });
  const [a] = await query<any>(
    "SELECT a.* FROM forn_arquivos a JOIN forn_protocolos f ON f.id=a.protocolo_id WHERE a.id=$1 AND f.entidade_id=ANY($2::uuid[])",
    [id, await idsEntidades(u)],
  );
  if (!a) return new Response(null, { status: 404 });
  const bytes = abrir(a.conteudo, a.protocolo_id + a.hash);
  if (hash(bytes) !== a.hash) return new Response(null, { status: 409 });
  await query(
    "INSERT INTO auditoria(usuario_id,acao,alvo) VALUES($1,'fornecedor.download',$2)",
    [u.id, id],
  );
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition":
        'attachment; filename="' + id + "." + a.mime.split("/")[1] + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
