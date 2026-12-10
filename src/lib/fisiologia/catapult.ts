/**
 * Leitura do CSV do Catapult, adaptada de guarani-corpo-tecnico/app/api/gps/route.js (parseGpsCSV):
 * - relatório em inglês (Player Name, Period Number/Name) e o modelo em português (Atleta, Posição, ...);
 * - relatório de goleiros (Total Dive Count/Load), com as métricas de mergulho e salto em "extras";
 * - linha com Period Number = 0 é a sessão inteira; as demais são os blocos (drills).
 * Mudanças em relação ao Guarani: aspas e separador (; ou ,) tratados corretamente, número com vírgula
 * decimal, data do modelo em português (AAAA-MM-DD) sem virar data inválida, arquivo sem a coluna de período
 * tratado como sessão inteira, duração em minutos (aceita hh:mm:ss) e métricas já como número.
 */

export type LinhaGps = {
  nome: string; posicao: string; bloco: string; // "" = sessão inteira
  distancia: number; hsr: number; sprint: number; n_sprints: number; aceleracoes: number; desaceleracoes: number; vel_max: number;
  duracao_min: number | null; extras: Record<string, number> | null;
};
export type ArquivoGps = { data: string | null; formato: "EN" | "PT"; goleiros: boolean; linhas: LinhaGps[]; blocos: string[] };

/** Divide uma linha de CSV respeitando aspas. */
export function camposCsv(linha: string, sep = ","): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') { if (q && linha[i + 1] === '"') { cur += '"'; i++; } else q = !q; continue; }
    if (c === sep && !q) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Número do relatório: aceita "1234.5", "1234,5" e "1.234,5". Vazio ou inválido vira 0. */
export function numero(v: unknown): number {
  let s = String(v ?? "").trim().replace(/\s/g, "");
  if (!s) return 0;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else if (s.includes(",")) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** Duração em minutos: "01:12:30" → 72,5; "4350" (segundos, coluna Time (s)) → 72,5; "72.5" (minutos) → 72,5. */
export function minutos(v: unknown, emSegundos = false): number | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m) return Math.round(((Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / 60 : 0))) * 10) / 10;
  const n = numero(s);
  if (!n) return null;
  return Math.round((emSegundos ? n / 60 : n) * 10) / 10;
}

function dataDoArquivo(linhas: string[]): string | null {
  for (const l of linhas.slice(0, 6)) {
    const en = l.match(/Date[:\s,;]+(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
    if (en) return `${en[3]}-${en[2].padStart(2, "0")}-${en[1].padStart(2, "0")}`;
    const pt = l.match(/^[^,;]*[,;](\d{4}-\d{2}-\d{2})/);
    if (pt) return pt[1];
  }
  for (const l of linhas) {
    const pt = l.match(/[,;](\d{4}-\d{2}-\d{2})[,;]/);
    if (pt) return pt[1];
  }
  return null;
}

export function lerCatapult(texto: string): ArquivoGps | { erro: string } {
  const linhas = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  let cab = -1, formato: "EN" | "PT" = "EN";
  for (let i = 0; i < linhas.length; i++) {
    if (linhas[i].includes("Player Name")) { cab = i; formato = "EN"; break; }
    if (/(^|[,;"])Atleta([,;"]|$)/.test(linhas[i])) { cab = i; formato = "PT"; break; }
  }
  if (cab < 0) return { erro: "Cabeçalho não encontrado: o arquivo precisa da coluna Player Name (relatório do Catapult) ou Atleta (modelo em português)." };
  const sep = linhas[cab].split(";").length > linhas[cab].split(",").length ? ";" : ",";
  const h = camposCsv(linhas[cab], sep).map((x) => x.replace(/"/g, "").trim());
  const goleiros = h.includes("Total Dive Count") || h.includes("Total Dive Load");
  const temPeriodo = h.includes("Period Number");
  const pt = formato === "PT";
  const todas: (LinhaGps & { periodo: string })[] = [];
  for (const bruta of linhas.slice(cab + 1)) {
    if (!bruta.trim()) continue;
    const v = camposCsv(bruta, sep);
    if (v.length < Math.min(h.length, 2)) continue;
    const r: Record<string, string> = {};
    h.forEach((k, i) => { r[k] = v[i] ?? ""; });
    const nome = (pt ? r["Atleta"] : r["Player Name"])?.trim();
    if (!nome) continue;
    const periodo = pt || !temPeriodo ? "0" : (r["Period Number"] ?? "").trim();
    const bloco = periodo === "0" ? "" : (r["Period Name"] || r["Period Number"] || "").trim();
    const duracao = pt ? null : r["Duration"] ? minutos(r["Duration"]) : r["Period Duration"] ? minutos(r["Period Duration"]) : r["Time (s)"] ? minutos(r["Time (s)"], true) : null;
    if (goleiros) {
      todas.push({
        nome, posicao: r["Position Name"] || "Goleiro", bloco, periodo,
        distancia: numero(r["Total Distance"]), hsr: 0, sprint: 0, n_sprints: 0,
        aceleracoes: numero(r["Acceleration B1-3 Total Efforts (Gen 2)"]), desaceleracoes: numero(r["Deceleration B1-3 Total Efforts (Gen 2)"]), vel_max: 0,
        duracao_min: duracao,
        extras: {
          mergulhos: numero(r["Total Dive Count"]), carga_mergulho: numero(r["Total Dive Load"]),
          carga_mergulho_dir: numero(r["Total Dive Load Right"]), carga_mergulho_esq: numero(r["Total Dive Load Left"]),
          mergulhos_centro: numero(r["Dive Centre Count"]), mergulhos_esq: numero(r["Dive Left Count"]), mergulhos_dir: numero(r["Dive Right Count"]),
          saltos_alta: numero(r["IMA Jump Count High Band"]), saltos_media: numero(r["IMA Jump Count Med Band"]), saltos_baixa: numero(r["IMA Jump Count Low Band"]),
        },
      });
    } else {
      todas.push({
        nome, posicao: (pt ? r["Posição"] || r["Posicao"] : r["Position Name"]) || "", bloco, periodo,
        distancia: numero(pt ? r["Distância Total (m)"] || r["Distancia Total (m)"] : r["Total Distance"]),
        hsr: numero(pt ? r["HSR >20km/h (m)"] : r["Distância (> 20 Km/h) (m)"] || r["Distance > 20km/h (m)"]),
        sprint: numero(pt ? r["Sprint >25km/h (m)"] : r["Distância em Sprint (> 25 Km/h) (m)"] || r["Distance Sprint > 25km/h (m)"]),
        n_sprints: numero(pt ? r["Nº Sprints"] || r["No Sprints"] : r["Nº Esforços (> 25 Km/h)"] || r["Sprints (nº)"] || r["Sprint Count"] || r["Nb Efforts (> 25 Km/h)"]),
        aceleracoes: numero(pt ? r["Acelerações"] || r["Aceleracoes"] : r["Acc > 3 m/s² (nº)"] || r["Acceleration Count"]),
        desaceleracoes: numero(pt ? r["Desacelerações"] || r["Desaceleracoes"] : r["Decel < - 3 m/s² (nº)"] || r["Deceleration Count"]),
        vel_max: numero(pt ? r["Vel. Máxima (km/h)"] || r["Vel. Maxima (km/h)"] : r["Maximum Velocity"]),
        duracao_min: duracao, extras: null,
      });
    }
  }
  const linhasOk = todas.map(({ periodo: _p, ...l }) => l); // eslint-disable-line @typescript-eslint/no-unused-vars
  if (!linhasOk.some((l) => l.bloco === "")) return { erro: "Nenhum atleta com a sessão inteira (Period Number = 0) no arquivo." };
  const blocos = [...new Set(linhasOk.filter((l) => l.bloco).map((l) => l.bloco))];
  return { data: dataDoArquivo(linhas), formato, goleiros, linhas: linhasOk, blocos };
}
