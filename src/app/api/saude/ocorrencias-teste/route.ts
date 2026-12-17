import { NextResponse } from "next/server";
import { pode, registrar, usuarioAtual } from "@/server/auth";
import { criarRegistro, pendenciasLiberacao } from "@/server/saude/ficha-clinica";
import { ErroClinico } from "@/lib/saude/ligacao-clinica.mjs";

export const dynamic = "force-dynamic";

/**
 * Dor durante teste registrada por quem aplica a avaliação (preparação física ou DM).
 * Quem não tem o DM vê só a pendência (atleta, teste e data), sem região, intensidade nem observação.
 */
export async function GET() {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (!pode(u, "fisiologia") && !pode(u, "dm")) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  return NextResponse.json({ pendencias: await pendenciasLiberacao() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const u = await usuarioAtual();
  if (!u) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (!pode(u, "fisiologia", "editar") && !pode(u, "dm", "editar")) return NextResponse.json({ error: "Seu perfil não registra avaliações." }, { status: 403 });
  try {
    const r = await criarRegistro(u, "ocorrencia", await req.json());
    await registrar(u.id, "saude.ocorrencia_teste.post", `/api/saude/ocorrencias-teste#${(r as { id: number }).id}`).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroClinico) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[saude.ocorrencias]", e);
    return NextResponse.json({ error: "Não foi possível registrar." }, { status: 500 });
  }
}
