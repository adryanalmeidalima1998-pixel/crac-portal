"use client";
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart, ReferenceLine,
} from "recharts";
import { compacto, mesCurto, moeda } from "@/lib/format";

const eixoValor = (v: unknown) => compacto(Number(v)).replace("R$ ", "");

import { COR, COR_GRUPO } from "@/lib/cores";
export { COR, COR_GRUPO };

const fmtTooltip = (v: unknown) => moeda(Number(v));
const eixo = { fontSize: 11, fill: "#71717a" };

export function GraficoMensal({ dados }: { dados: { mes: string; receitas: number; despesas: number; resultado: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={290}>
      <ComposedChart data={dados} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
        <CartesianGrid stroke="#eee" vertical={false} />
        <XAxis dataKey="mes" tickFormatter={mesCurto} tick={eixo} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={eixoValor} tick={eixo} axisLine={false} tickLine={false} width={70} />
        <Tooltip formatter={fmtTooltip} labelFormatter={(l) => mesCurto(String(l))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0} stroke="#a1a1aa" />
        <Bar dataKey="receitas" name="Receitas" fill={COR.receita} radius={[4, 4, 0, 0]} maxBarSize={34} />
        <Bar dataKey="despesas" name="Despesas" fill={COR.despesa} radius={[4, 4, 0, 0]} maxBarSize={34} />
        <Line dataKey="resultado" name="Resultado" stroke={COR.resultado} strokeWidth={2} dot={{ r: 3 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function GraficoFluxo({ dados }: { dados: { mes: string; recReal: number; despReal: number; recPrev: number; despPrev: number; saldo: number }[] }) {
  const linhas = dados.map((d) => ({ ...d, despReal: -d.despReal, despPrev: -d.despPrev }));
  return (
    <ResponsiveContainer width="100%" height={310}>
      <ComposedChart data={linhas} stackOffset="sign" margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
        <CartesianGrid stroke="#eee" vertical={false} />
        <XAxis dataKey="mes" tickFormatter={mesCurto} tick={eixo} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={eixoValor} tick={eixo} axisLine={false} tickLine={false} width={70} />
        <Tooltip formatter={(v) => moeda(Math.abs(Number(v)))} labelFormatter={(l) => mesCurto(String(l))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0} stroke="#a1a1aa" />
        <Bar dataKey="recReal" name="Entradas realizadas" stackId="e" fill={COR.receita} maxBarSize={34} />
        <Bar dataKey="recPrev" name="Entradas previstas" stackId="e" fill={COR.previsto} maxBarSize={34} />
        <Bar dataKey="despReal" name="Saídas realizadas" stackId="e" fill={COR.despesa} maxBarSize={34} />
        <Bar dataKey="despPrev" name="Saídas previstas" stackId="e" fill={COR.previstoDesp} maxBarSize={34} />
        <Line dataKey="saldo" name="Saldo acumulado" stroke={COR.resultado} strokeWidth={2} dot={{ r: 3 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function GraficoSaldo({ dados }: { dados: { mes: string; saldo: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <AreaChart data={dados} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="saldo" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COR.receita} stopOpacity={0.35} />
            <stop offset="100%" stopColor={COR.receita} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#eee" vertical={false} />
        <XAxis dataKey="mes" tickFormatter={mesCurto} tick={eixo} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={eixoValor} tick={eixo} axisLine={false} tickLine={false} width={70} />
        <Tooltip formatter={fmtTooltip} labelFormatter={(l) => mesCurto(String(l))} />
        <ReferenceLine y={0} stroke={COR.despesa} strokeDasharray="4 4" />
        <Area dataKey="saldo" name="Saldo" stroke={COR.receita} fill="url(#saldo)" strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Barras({ dados, cor }: { dados: { nome: string; total: number }[]; cor: string }) {
  const altura = Math.max(140, dados.length * 30 + 20);
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <BarChart data={dados} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="nome" width={150} tick={{ fontSize: 11, fill: "#3f3f46" }} axisLine={false} tickLine={false} />
        <Tooltip formatter={fmtTooltip} />
        <Bar dataKey="total" name="Total" fill={cor} radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}


/** Custo por grupo, mês a mês (barras empilhadas), com as entradas em linha. */
export function GraficoFolha({ dados }: { dados: ({ mes: string; entradas: number | null } & Record<string, number | string | null>)[] }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={dados} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
        <CartesianGrid stroke="#eee" vertical={false} />
        <XAxis dataKey="mes" tickFormatter={(m) => mesCurto(String(m))} tick={eixo} axisLine={false} tickLine={false} />
        <YAxis tickFormatter={eixoValor} tick={eixo} axisLine={false} tickLine={false} width={70} />
        <Tooltip formatter={fmtTooltip} labelFormatter={(l) => mesCurto(String(l))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {Object.entries(COR_GRUPO).map(([g, c]) => (
          <Bar key={g} dataKey={g} name={g} stackId="custo" fill={c} maxBarSize={44} />
        ))}
        <Line dataKey="entradas" name="Entradas" stroke="#147d53" strokeWidth={2.5} dot={{ r: 4 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

const PALETA = ["#0a7bb8", "#063b5c", "#5bb6e3", "#2a9d8f", "#f2c200", "#e76f51", "#8d99ae", "#6a4c93", "#b5838d", "#a1a1aa"];

/** Caminhos SVG de uma rosca de 170px (raio 80, furo 52). */
function arcos(valores: number[]) {
  const total = valores.reduce((a, v) => a + Math.max(0, v), 0) || 1;
  const r = 80, ri = 52, c = 85;
  const p = (rr: number, t: number) => `${c + rr * Math.cos(t)} ${c + rr * Math.sin(t)}`;
  let ang = -Math.PI / 2;
  return valores.map((v) => {
    const a = (Math.max(0, v) / total) * Math.PI * 2;
    const a0 = ang, a1 = ang + Math.min(a, Math.PI * 2 - 0.0001);
    ang += a;
    if (a <= 0) return "";
    const g = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${p(r, a0)} A ${r} ${r} 0 ${g} 1 ${p(r, a1)} L ${p(ri, a1)} A ${ri} ${ri} 0 ${g} 0 ${p(ri, a0)} Z`;
  });
}

/** Rosca com legenda (participação de cada parte). */
export function GraficoRosca({ dados, cores }: { dados: { nome: string; total: number }[]; cores?: string[] }) {
  const total = dados.reduce((a, d) => a + d.total, 0) || 1;
  return (
    <div className="rosca">
      <svg width={170} height={170} viewBox="0 0 170 170" role="img" aria-label="Gráfico de rosca" style={{ flex: "none" }}>
        {arcos(dados.map((d) => d.total)).map((d, i) => (
          <path key={dados[i].nome} d={d} fill={cores?.[i] ?? PALETA[i % PALETA.length]} stroke="#fff" strokeWidth={1.5}>
            <title>{`${dados[i].nome}: ${moeda(dados[i].total)}`}</title>
          </path>
        ))}
      </svg>
      <ul className="rosca-legenda">
        {dados.map((d, i) => (
          <li key={d.nome}>
            <i style={{ background: cores?.[i] ?? PALETA[i % PALETA.length] }} />
            <span>{d.nome}</span>
            <b className="num">{moeda(d.total)}</b>
            <small className="num muted">{((d.total / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Barras horizontais com cor por item (ex.: variação positiva/negativa). */
export function BarrasCor({ dados, formato = "moeda" }: { dados: { nome: string; total: number; cor: string }[]; formato?: "moeda" | "qtd" }) {
  const altura = Math.max(120, dados.length * 30 + 20);
  const fmt = (v: unknown) => (formato === "qtd" ? String(v) : moeda(Number(v)));
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <BarChart data={dados} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="nome" width={160} tick={{ fontSize: 11, fill: "#3f3f46" }} axisLine={false} tickLine={false} />
        <ReferenceLine x={0} stroke="#a1a1aa" />
        <Tooltip formatter={fmt} />
        <Bar dataKey="total" name={formato === "qtd" ? "Quantidade" : "Valor"} radius={[0, 4, 4, 0]} maxBarSize={18}>
          {dados.map((d) => <Cell key={d.nome} fill={d.cor} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
