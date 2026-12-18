import { usuarioAtual } from "@/server/auth";
import { podeGerencial } from "@/server/finance/gerencial";
import { painelFontes } from "@/server/finance/fontes";
const cell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
};
const br = (x: number | null) =>
  x === null ? "" : (x / 100).toFixed(2).replace(".", ",");
export async function GET(req:Request) {
  const p=new URL(req.url).searchParams;
  const u = await usuarioAtual();
  if (!u || u.trocar_senha || !podeGerencial(u, "ver"))
    return new Response("Sem acesso", { status: 403 });
  const d = await painelFontes(u);
  const rows = [
    [
      "Entidade","CNPJ","Conta",
      "Fonte",
      "Instrumento",
      "Rubrica",
      "Orçamento atualizado",
      "Reservado",
      "Comprometido",
      "Realizado",
      "Liberação",
      "Rendimentos",
      "Restituições",
      "Movimento líquido",
      "Saldo extrato importado",
      "Previsto",
      "Movimento conciliado",
      "Programa",
      "Tipo de gasto",
      "Original",
      "Evidência",
    ],
    ...d.fontes.filter(f=>(!p.get("entidade")||p.get("entidade")===f.entidade_id)&&(!p.get("conta")||p.get("conta")===f.conta_id)&&(!p.get("fonte")||p.get("fonte")===f.id)).flatMap((f) => [
      [
        f.entidade,f.cnpj??"",f.conta,
        f.nome,
        f.numero ?? "",
        "TOTAL FONTE",
        "",
        "",
        br(f.comprometido),
        br(f.realizado),
        br(f.liberado),
        br(f.rendimentos),
        br(f.restituicoes),
        br(f.saldo),
        br(f.saldoExtrato),
        br(f.previsto),
        br(f.conciliado),
        "",
        "",
        "",
        f.evidencia,
      ],
      ...d.rubricas
        .filter((r) => r.fonte_id === f.id)
        .map((r) => [
          f.entidade,f.cnpj??"",f.conta,
          f.nome,
          f.numero ?? "",
          r.nome,
          Number(r.atualizado).toFixed(2).replace(".", ","),
          br(r.reservado),
          br(r.comprometido),
          br(r.realizado),
          br(r.entrada),
          br(r.juros),
          br(r.devolvido),
          br(r.vinculado),
          "",
          br(r.previsto),
          br(r.conciliado),
          r.programa,
          r.gasto,
          Number(r.original).toFixed(2).replace(".", ","),
          r.evidencia,
        ]),
    ]),
  ];
  return new Response(
    "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="fontes-crac.csv"',
        "Cache-Control": "private, no-store",
      },
    },
  );
}
