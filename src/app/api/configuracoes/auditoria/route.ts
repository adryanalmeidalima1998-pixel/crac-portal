import { usuarioAtual } from "@/server/auth";
import { excel, respostaExcel } from "@/server/excel";
import { moduloDe } from "@/lib/configuracao";
import { permite } from "@/lib/permissoes";
import { consultarAuditoria, FiltroAuditoria } from "@/server/configuracao";

export const dynamic = "force-dynamic";

/** Exporta a auditoria com os mesmos filtros da tela (até 20 mil linhas). */
export async function GET(request: Request) {
  const u = await usuarioAtual();
  if (!u) return new Response("Entre no portal.", { status: 401 });
  if (!permite(u.perfil, "cfg.config", "auditoria")) return new Response("Não encontrado.", { status: 404 });
  const f = FiltroAuditoria.parse(Object.fromEntries(new URL(request.url).searchParams));
  const r = await consultarAuditoria(u, { ...f, pagina: 1 }, 20000);
  const buf = await excel([{ nome: "Auditoria", linhas: [
    ["Quando", "Usuário", "Perfil", "Módulo", "Ação", "Documento", "Detalhes"],
    ...r.linhas.map((l) => [l.quando, l.usuario ?? "sistema", l.perfil ?? "", moduloDe(l.acao), l.acao, l.alvo ?? "", JSON.stringify(l.detalhes ?? {})]),
  ] }]);
  return respostaExcel(buf, "auditoria-crac.xlsx");
}
