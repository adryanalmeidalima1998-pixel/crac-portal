/**
 * Peças dos relatórios em PDF do portal: fonte, cores, página com cabeçalho e
 * rodapé, capa, cartões de indicador, tabelas e gráficos desenhados em SVG.
 * Tudo é gerado no servidor, sem navegador.
 */
import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { Document, Font, Image, Page, Path, Rect, StyleSheet, Svg, Text, View, Line, G } from "@react-pdf/renderer";
type Style = import("@react-pdf/renderer").Styles[string];
import { compacto, moeda } from "@/lib/format";

/* ---------- Fonte e identidade ---------- */

const FONTES = path.join(process.cwd(), "assets", "fonts");
let registrada = false;
function registrarFonte() {
  if (registrada) return;
  Font.register({
    family: "Geist",
    fonts: [
      { src: path.join(FONTES, "Geist-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONTES, "Geist-Medium.ttf"), fontWeight: 500 },
      { src: path.join(FONTES, "Geist-SemiBold.ttf"), fontWeight: 600 },
      { src: path.join(FONTES, "Geist-Bold.ttf"), fontWeight: 700 },
      { src: path.join(FONTES, "Geist-Black.ttf"), fontWeight: 900 },
    ],
  });
  Font.registerHyphenationCallback((w) => [w]);
  registrada = true;
}

let escudoCache: Buffer | null = null;
const escudo = () => (escudoCache ??= readFileSync(path.join(process.cwd(), "public", "brand", "crac-escudo.png")));

export const C = {
  azul: "#0a7bb8",
  marinho: "#063b5c",
  celeste: "#5bb6e3",
  gelo: "#e7f4fb",
  tinta: "#18181b",
  cinza: "#71717a",
  linha: "#e4e4e7",
  fundo: "#f7f7f5",
  verde: "#147d53",
  vermelho: "#b42318",
  ambar: "#986400",
  ouro: "#f2c200",
  neutro: "#a1a1aa",
};
export const COR_GRUPO: Record<string, string> = {
  "Elenco": C.azul,
  "Comissão técnica": C.marinho,
  "Prestadores permanentes": C.celeste,
  "Outras despesas": C.neutro,
};
export const PALETA = [C.azul, C.marinho, C.celeste, "#2a9d8f", C.ouro, "#e76f51", "#8d99ae", "#6a4c93", "#b5838d", C.neutro];

export const s = StyleSheet.create({
  pagina: { fontFamily: "Geist", fontSize: 9, color: C.tinta, paddingTop: 74, paddingBottom: 46, paddingHorizontal: 36, backgroundColor: "#fff" },
  cab: { position: "absolute", top: 0, left: 0, right: 0, height: 58, flexDirection: "row", alignItems: "center", paddingHorizontal: 36, borderBottomWidth: 2, borderBottomColor: C.azul },
  cabTitulo: { fontSize: 8, fontWeight: 900, textTransform: "uppercase", letterSpacing: 1.2 },
  cabSub: { fontSize: 7, color: C.cinza, marginTop: 2, textTransform: "uppercase", letterSpacing: 0.8 },
  rodape: { position: "absolute", bottom: 18, left: 36, right: 36, flexDirection: "row", justifyContent: "space-between", fontSize: 6.5, color: C.cinza, borderTopWidth: 0.5, borderTopColor: C.linha, paddingTop: 6 },
  kicker: { fontSize: 7, fontWeight: 700, color: C.azul, textTransform: "uppercase", letterSpacing: 1.4, marginBottom: 4 },
  h1: { fontSize: 20, fontWeight: 900, letterSpacing: -0.4, textTransform: "uppercase", marginBottom: 14 },
  h2: { fontSize: 10.5, fontWeight: 900, textTransform: "uppercase", letterSpacing: 0.2 },
  nota: { fontSize: 7, color: C.cinza },
  card: { borderWidth: 0.7, borderColor: C.linha, borderRadius: 8, padding: 12, backgroundColor: "#fff" },
  linhaFlex: { flexDirection: "row", gap: 10 },
});

/* ---------- Estrutura ---------- */

export function Documento({ titulo, children }: { titulo: string; children: ReactNode }) {
  registrarFonte();
  return (
    <Document title={titulo} author="CRAC - Portal de Gestão" creator="Portal de Gestão do CRAC" producer="Portal de Gestão do CRAC" language="pt-BR">
      {children}
    </Document>
  );
}

/** Página A4 com cabeçalho (escudo, título do relatório) e rodapé com numeração. */
export function Pagina({ relatorio, periodo, gerado, children, paisagem, selo = "Confidencial" }: { relatorio: string; periodo: string; gerado: string; children: ReactNode; paisagem?: boolean; selo?: string | null }) {
  return (
    <Page size="A4" orientation={paisagem ? "landscape" : "portrait"} style={s.pagina}>
      <View style={s.cab} fixed>
        <Image src={{ data: escudo(), format: "png" }} style={{ width: 26, height: 35, marginRight: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={s.cabTitulo}>CRAC · {relatorio}</Text>
          <Text style={s.cabSub}>{periodo}</Text>
        </View>
        {selo ? <Text style={{ fontSize: 6.5, fontWeight: 700, color: "#fff", backgroundColor: C.azul, paddingVertical: 3, paddingHorizontal: 6, textTransform: "uppercase", letterSpacing: 0.8 }}>{selo}</Text> : null}
      </View>
      {children}
      <View style={s.rodape} fixed>
        <Text>Clube Recreativo e Atlético Catalano · Portal de Gestão · gerado em {gerado}</Text>
        <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
      </View>
    </Page>
  );
}

/** Capa: faixa marinho com o escudo, título e um resumo de três números. */
export function Capa({ titulo, subtitulo, periodo, gerado, destaques }: {
  titulo: string; subtitulo: string; periodo: string; gerado: string; destaques: { rotulo: string; valor: string; nota?: string }[];
}) {
  return (
    <Page size="A4" style={{ fontFamily: "Geist", backgroundColor: "#fff", color: C.tinta }}>
      <View style={{ height: 520, backgroundColor: C.marinho, paddingHorizontal: 48, paddingTop: 54, position: "relative" }}>
        <Svg width={595} height={520} style={{ position: "absolute", top: 0, left: 0 }}>
          <Path d="M 330 0 L 595 0 L 595 520 L 140 520 Z" fill={C.azul} fillOpacity={0.35} />
          <Path d="M 470 0 L 595 0 L 595 260 Z" fill={C.celeste} fillOpacity={0.25} />
          <Rect x={0} y={516} width={595} height={4} fill={C.ouro} />
        </Svg>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ backgroundColor: "#fff", borderRadius: 14, padding: 12 }}>
            <Image src={{ data: escudo(), format: "png" }} style={{ width: 62, height: 84 }} />
          </View>
          <View style={{ marginLeft: 16 }}>
            <Text style={{ color: "#fff", fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: 1.6 }}>CRAC</Text>
            <Text style={{ color: "#cfe8f6", fontSize: 7.5, textTransform: "uppercase", letterSpacing: 1.2, marginTop: 3 }}>Clube Recreativo e Atlético Catalano</Text>
            <Text style={{ color: "#cfe8f6", fontSize: 7.5, textTransform: "uppercase", letterSpacing: 1.2, marginTop: 2 }}>Portal de Gestão</Text>
          </View>
        </View>
        <View style={{ marginTop: 150 }}>
          <Text style={{ color: C.ouro, fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2 }}>{subtitulo}</Text>
          <Text style={{ color: "#fff", fontSize: 38, fontWeight: 900, textTransform: "uppercase", letterSpacing: -1, lineHeight: 1.02, marginTop: 10, maxWidth: 440 }}>{titulo}</Text>
          <Text style={{ color: "#cfe8f6", fontSize: 12, marginTop: 14 }}>{periodo}</Text>
        </View>
      </View>
      <View style={{ paddingHorizontal: 48, paddingTop: 34, flexDirection: "row", gap: 14 }}>
        {destaques.map((d) => (
          <View key={d.rotulo} style={{ flex: 1, borderLeftWidth: 3, borderLeftColor: C.azul, paddingLeft: 10 }}>
            <Text style={{ fontSize: 7, color: C.cinza, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.9 }}>{d.rotulo}</Text>
            <Text style={{ fontSize: 17, fontWeight: 900, marginTop: 5, letterSpacing: -0.3 }}>{d.valor}</Text>
            {d.nota ? <Text style={{ fontSize: 7, color: C.cinza, marginTop: 3 }}>{d.nota}</Text> : null}
          </View>
        ))}
      </View>
      <View style={{ position: "absolute", bottom: 30, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: C.cinza, borderTopWidth: 0.5, borderTopColor: C.linha, paddingTop: 8 }}>
        <Text>Documento confidencial · uso interno da diretoria</Text>
        <Text>Gerado em {gerado}</Text>
      </View>
    </Page>
  );
}

/* ---------- Blocos ---------- */

export function Titulo({ kicker, children }: { kicker?: string; children: ReactNode }) {
  return (
    <View minPresenceAhead={80}>
      {kicker ? <Text style={s.kicker}>{kicker}</Text> : null}
      <Text style={s.h1}>{children}</Text>
    </View>
  );
}

export function Secao({ titulo, nota, children, style }: { titulo: string; nota?: string; children: ReactNode; style?: Style }) {
  return (
    <View style={[s.card, { marginBottom: 10 }, style ?? {}]} wrap={false}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
        <Text style={s.h2}>{titulo}</Text>
        {nota ? <Text style={s.nota}>{nota}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export type KpiDado = { rotulo: string; valor: string; nota?: string; cor?: string; tom?: "pos" | "neg" };

export function Kpis({ itens, colunas = 4 }: { itens: KpiDado[]; colunas?: number }) {
  const linhas: KpiDado[][] = [];
  for (let i = 0; i < itens.length; i += colunas) linhas.push(itens.slice(i, i + colunas));
  return (
    <View style={{ marginBottom: 10, gap: 8 }}>
      {linhas.map((l, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          {l.map((k) => (
            <View key={k.rotulo} style={{ flex: 1, borderWidth: 0.7, borderColor: C.linha, borderRadius: 8, padding: 10, borderTopWidth: 3, borderTopColor: k.cor ?? C.azul }}>
              <Text style={{ fontSize: 6.5, fontWeight: 700, color: C.cinza, textTransform: "uppercase", letterSpacing: 0.8 }}>{k.rotulo}</Text>
              <Text style={{ fontSize: 14, fontWeight: 900, marginTop: 4, letterSpacing: -0.3, color: k.tom === "neg" ? C.vermelho : k.tom === "pos" ? C.verde : C.tinta }}>{k.valor}</Text>
              {k.nota ? <Text style={{ fontSize: 6.5, color: C.cinza, marginTop: 3 }}>{k.nota}</Text> : null}
            </View>
          ))}
          {Array.from({ length: colunas - l.length }).map((_, j) => <View key={`v${j}`} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  );
}

/** Lista de leituras curtas, com marcador colorido. */
export function Leituras({ itens }: { itens: { texto: string; tom?: "pos" | "neg" | "neutro" }[] }) {
  return (
    <View style={{ gap: 5 }}>
      {itens.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 3, marginRight: 7, backgroundColor: x.tom === "neg" ? C.vermelho : x.tom === "pos" ? C.verde : C.azul }} />
          <Text style={{ flex: 1, fontSize: 8.5, lineHeight: 1.45 }}>{x.texto}</Text>
        </View>
      ))}
    </View>
  );
}

export type Coluna<T> = { titulo: string; largura?: number; num?: boolean; valor: (x: T) => string; estilo?: (x: T) => Style | undefined };

export function Tabela<T>({ colunas, linhas, total, zebra = true, fonte = 7.5 }: { colunas: Coluna<T>[]; linhas: T[]; total?: string[]; zebra?: boolean; fonte?: number }) {
  const cel = (c: Coluna<T>) => ({ flex: c.largura ?? 1, textAlign: (c.num ? "right" : "left") as "right" | "left", paddingHorizontal: 4 });
  return (
    <View>
      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.tinta, paddingBottom: 4 }} fixed>
        {colunas.map((c) => <Text key={c.titulo} style={[cel(c), { fontSize: 6.5, fontWeight: 700, color: C.cinza, textTransform: "uppercase", letterSpacing: 0.5 }]}>{c.titulo}</Text>)}
      </View>
      {linhas.map((x, i) => (
        <View key={i} wrap={false} style={{ flexDirection: "row", paddingVertical: 3.5, backgroundColor: zebra && i % 2 ? "#fafafa" : "#fff", borderBottomWidth: 0.3, borderBottomColor: C.linha }}>
          {colunas.map((c) => <Text key={c.titulo} style={[cel(c), { fontSize: fonte }, c.estilo?.(x) ?? {}]}>{c.valor(x)}</Text>)}
        </View>
      ))}
      {total ? (
        <View wrap={false} style={{ flexDirection: "row", paddingVertical: 4, borderTopWidth: 1, borderTopColor: C.tinta }}>
          {colunas.map((c, i) => <Text key={c.titulo} style={[cel(c), { fontSize: fonte - 0.3, fontWeight: 700 }]}>{total[i] ?? ""}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

/* ---------- Gráficos ---------- */

function teto(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
const curto = (v: number) => compacto(v).replace("R$ ", "");

export function Legenda({ itens }: { itens: { rotulo: string; cor: string; linha?: boolean }[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 }}>
      {itens.map((x) => (
        <View key={x.rotulo} style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ width: x.linha ? 12 : 7, height: x.linha ? 2 : 7, borderRadius: x.linha ? 0 : 2, backgroundColor: x.cor, marginRight: 4 }} />
          <Text style={{ fontSize: 6.8, color: C.cinza }}>{x.rotulo}</Text>
        </View>
      ))}
    </View>
  );
}

/** Colunas empilhadas por categoria, com linha opcional (ex.: entradas). */
export function Colunas({ categorias, series, linha, largura = 523, altura = 190 }: {
  categorias: string[];
  series: { nome: string; cor: string; valores: number[] }[];
  linha?: { nome: string; cor: string; valores: (number | null)[] };
  largura?: number; altura?: number;
}) {
  const esq = 40, base = altura - 18, topo = 8;
  const somas = categorias.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.valores[i] ?? 0), 0));
  const max = teto(Math.max(...somas, ...(linha?.valores.map((v) => v ?? 0) ?? [0])) * 1.05);
  const y = (v: number) => base - (v / max) * (base - topo);
  const passo = (largura - esq) / Math.max(1, categorias.length);
  const lb = Math.min(34, passo * 0.56);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const pts = linha ? linha.valores.map((v, i) => (v === null ? null : { x: esq + passo * i + passo / 2, y: y(v) })) : [];
  return (
    <View>
      <Svg width={largura} height={altura}>
        {ticks.map((t) => (
          <G key={t}>
            <Line x1={esq} x2={largura} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#a1a1aa" : "#eeeeee"} strokeWidth={t === 0 ? 0.8 : 0.6} />
            <Text x={esq - 5} y={y(t) + 2.5} style={{ fontSize: 6, fill: C.cinza }} textAnchor="end">{curto(t)}</Text>
          </G>
        ))}
        {categorias.map((cat, i) => {
          let acc = 0;
          const x = esq + passo * i + (passo - lb) / 2;
          return (
            <G key={cat}>
              {series.map((s) => {
                const v = Math.max(0, s.valores[i] ?? 0);
                if (!v) return null;
                const y1 = y(acc + v), y0 = y(acc);
                acc += v;
                return <Rect key={s.nome} x={x} y={y1} width={lb} height={Math.max(0.5, y0 - y1)} fill={s.cor} />;
              })}
              <Text x={esq + passo * i + passo / 2} y={altura - 5} style={{ fontSize: 6.5, fill: C.cinza }} textAnchor="middle">{cat}</Text>
            </G>
          );
        })}
        {linha && pts.length > 1 ? (
          <Path
            d={pts.reduce((d, p, i) => (p ? `${d}${d && pts[i - 1] ? " L" : " M"} ${p.x} ${p.y}` : d), "")}
            stroke={linha.cor} strokeWidth={1.6} fill="none"
          />
        ) : null}
        {pts.map((p, i) => (p ? <Rect key={i} x={p.x - 2.2} y={p.y - 2.2} width={4.4} height={4.4} fill="#fff" stroke={linha!.cor} strokeWidth={1.2} /> : null))}
      </Svg>
      <Legenda itens={[...series.map((s) => ({ rotulo: s.nome, cor: s.cor })), ...(linha ? [{ rotulo: linha.nome, cor: linha.cor, linha: true }] : [])]} />
    </View>
  );
}

/** Barras horizontais com rótulo e valor; `max` permite comparar duas listas na mesma escala. */
export function BarrasH({ itens, max, formato = moeda, cor = C.azul, larguraRotulo = 34 }: {
  itens: { rotulo: string; valor: number; cor?: string; extra?: string }[];
  max?: number; formato?: (v: number) => string; cor?: string; larguraRotulo?: number;
}) {
  const m = max ?? Math.max(1, ...itens.map((x) => Math.abs(x.valor)));
  return (
    <View style={{ gap: 4.5 }}>
      {itens.map((x, i) => (
        <View key={`${i}-${x.rotulo}`} style={{ flexDirection: "row", alignItems: "center" }} wrap={false}>
          <Text style={{ width: `${larguraRotulo}%`, fontSize: 7.5, paddingRight: 6 }}>{x.rotulo}</Text>
          <View style={{ flex: 1, height: 9, backgroundColor: "#f1f1f3", borderRadius: 2 }}>
            <View style={{ width: `${Math.max(0.8, (Math.abs(x.valor) / m) * 100)}%`, height: 9, backgroundColor: x.cor ?? cor, borderRadius: 2 }} />
          </View>
          <Text style={{ width: 82, textAlign: "right", fontSize: 7.5, fontWeight: 700 }}>
            {formato(x.valor)}{x.extra ? <Text style={{ fontWeight: 400, color: C.cinza }}>{`  ${x.extra}`}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Rosca com legenda ao lado (valor e participação). */
export function Rosca({ fatias, tamanho = 120, centro, subcentro, vertical }: {
  fatias: { rotulo: string; valor: number; cor: string }[]; tamanho?: number; centro?: string; subcentro?: string;
  /** Legenda embaixo da rosca, para caixas estreitas. */
  vertical?: boolean;
}) {
  const total = fatias.reduce((a, f) => a + Math.max(0, f.valor), 0) || 1;
  const r = tamanho / 2, ri = r * 0.6, cx = r, cy = r;
  let ang = -Math.PI / 2;
  const arcos = fatias.filter((f) => f.valor > 0).map((f) => {
    const a = (f.valor / total) * Math.PI * 2;
    const a0 = ang, a1 = ang + Math.min(a, Math.PI * 2 - 0.0001);
    ang += a;
    const g = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rr: number, t: number) => `${cx + rr * Math.cos(t)} ${cy + rr * Math.sin(t)}`;
    return { f, d: `M ${p(r, a0)} A ${r} ${r} 0 ${g} 1 ${p(r, a1)} L ${p(ri, a1)} A ${ri} ${ri} 0 ${g} 0 ${p(ri, a0)} Z` };
  });
  return (
    <View style={{ flexDirection: vertical ? "column" : "row", alignItems: vertical ? "stretch" : "center", gap: vertical ? 10 : 14 }}>
      <View style={{ width: tamanho, height: tamanho, position: "relative", alignSelf: "center" }}>
        <Svg width={tamanho} height={tamanho}>
          {arcos.map(({ f, d }) => <Path key={f.rotulo} d={d} fill={f.cor} stroke="#fff" strokeWidth={1} />)}
        </Svg>
        {centro ? (
          <View style={{ position: "absolute", top: 0, left: 0, width: tamanho, height: tamanho, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: tamanho < 115 ? 7.5 : 9, fontWeight: 900 }}>{centro}</Text>
            {subcentro ? <Text style={{ fontSize: 6, color: C.cinza, marginTop: 1 }}>{subcentro}</Text> : null}
          </View>
        ) : null}
      </View>
      <View style={{ flex: vertical ? undefined : 1, gap: 4 }}>
        {fatias.filter((f) => f.valor > 0).map((f) => (
          <View key={f.rotulo} style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: f.cor, marginRight: 5 }} />
            <Text style={{ flex: 1, fontSize: 7.5, paddingRight: 4 }}>{f.rotulo}</Text>
            <Text style={{ fontSize: 7.5, fontWeight: 700, width: 70, textAlign: "right" }}>{moeda(f.valor)}</Text>
            <Text style={{ fontSize: 7, color: C.cinza, width: 34, textAlign: "right" }}>{`${((f.valor / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Barra 100% dividida em partes (ex.: fixo x variável). */
export function Divisao({ partes }: { partes: { rotulo: string; valor: number; cor: string }[] }) {
  const total = partes.reduce((a, p) => a + p.valor, 0) || 1;
  return (
    <View>
      <View style={{ flexDirection: "row", height: 14, borderRadius: 3, overflow: "hidden" }}>
        {partes.filter((p) => p.valor > 0).map((p) => <View key={p.rotulo} style={{ width: `${(p.valor / total) * 100}%`, backgroundColor: p.cor }} />)}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 5 }}>
        {partes.map((p) => (
          <Text key={p.rotulo} style={{ fontSize: 7.5 }}>
            <Text style={{ fontWeight: 700, color: p.cor }}>{p.rotulo}</Text>{`  ${moeda(p.valor)} (${((p.valor / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%)`}
          </Text>
        ))}
      </View>
    </View>
  );
}
