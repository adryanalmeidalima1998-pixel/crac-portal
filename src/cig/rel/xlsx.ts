import readXlsxFile from "read-excel-file/universal";

/**
 * Leitura de planilhas no formato que o código do CIG esperava do SheetJS
 * (SheetNames, Sheets e sheet_to_json com header: 1), sobre o read-excel-file
 * que a plataforma já usa. Funciona no navegador e no servidor.
 */
export type Workbook = { SheetNames: string[]; Sheets: Record<string, unknown[][]> };

export async function readWorkbook(input: Blob | ArrayBuffer | ArrayBufferView): Promise<Workbook> {
  const sheets = await readXlsxFile(input);
  const Sheets: Record<string, unknown[][]> = {};
  for (const s of sheets) Sheets[s.sheet] = s.data as unknown[][];
  return { SheetNames: sheets.map((s) => s.sheet), Sheets };
}

const isoDate = (d: Date) => d.toISOString().split("T")[0];

/**
 * Equivalente a XLSX.utils.sheet_to_json(ws, { header: 1, raw, defval }).
 * raw: false entrega datas em AAAA-MM-DD (os números continuam números).
 */
export function sheetRows(sheet: unknown[][] | undefined, opts: { raw?: boolean; defval?: unknown } = {}): unknown[][] {
  if (!sheet) return [];
  const raw = opts.raw ?? true;
  const fill = "defval" in opts;
  return sheet.map((row) =>
    row.map((cell) => {
      if (cell === null || cell === undefined || cell === "") return fill ? opts.defval : cell === "" ? "" : undefined;
      if (!raw && cell instanceof Date) return isoDate(cell);
      return cell;
    }),
  );
}
