import "server-only";
import writeXlsxFile from "write-excel-file/node";

type Celula = string | number | null;
/** Gera um .xlsx com várias abas: primeira linha de cada aba é o cabeçalho (em negrito). */
export async function excel(abas: { nome: string; linhas: Celula[][] }[]) {
  const sheets = abas.map((a) => ({
    sheet: a.nome.slice(0, 31),
    data: a.linhas.map((r, i) =>
      r.map((v) =>
        i === 0
          ? { value: String(v ?? ""), fontWeight: "bold" as const }
          : typeof v === "number"
            ? { value: v, type: Number, format: "#,##0.00" }
            : { value: v ?? "" },
      ),
    ),
  }));
  return writeXlsxFile(sheets as never).toBuffer();
}

export function respostaExcel(buf: Buffer, nome: string) {
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
