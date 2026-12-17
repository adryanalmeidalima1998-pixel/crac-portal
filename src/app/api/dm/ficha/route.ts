import { NextResponse } from "next/server";
import { rotaSaude } from "@/server/saude/sql";
import { usuarioAtual } from "@/server/auth";
import { criarRegistro, dorDoQuestionario, executarAcao, listarFicha } from "@/server/saude/ficha-clinica";
import { ErroClinico } from "@/lib/saude/ligacao-clinica.mjs";

export const dynamic = "force-dynamic";

function falha(e: unknown, padrao: string) {
  if (e instanceof ErroClinico) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[dm.ficha]", e);
  return NextResponse.json({ error: padrao }, { status: 500 });
}

async function GET_(req: Request) {
  try {
    if (new URL(req.url).searchParams.get("questionario") === "1") return NextResponse.json({ questionario: await dorDoQuestionario(60) }, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json(await listarFicha(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return falha(e, "Não foi possível carregar a ficha."); }
}

async function POST_(req: Request) {
  try {
    const u = await usuarioAtual();
    const { tipo, ...corpo } = await req.json();
    return NextResponse.json({ registro: await criarRegistro(u!, String(tipo), corpo) });
  } catch (e) { return falha(e, "Não foi possível salvar."); }
}

async function PATCH_(req: Request) {
  try {
    const u = await usuarioAtual();
    const { tipo, id, acao } = await req.json();
    await executarAcao(u!, String(tipo), id, String(acao));
    return NextResponse.json({ ok: true });
  } catch (e) { return falha(e, "Não foi possível atualizar."); }
}

export const GET = rotaSaude(GET_, "ficha");
export const POST = rotaSaude(POST_, "ficha");
export const PATCH = rotaSaude(PATCH_, "ficha");
