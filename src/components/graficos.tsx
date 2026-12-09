"use client";
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart, ReferenceLine,
} from "recharts";
import { compacto, mesCurto, moeda } from "@/lib/format";

const eixoValor = (v: unknown) => compacto(Number(v)).replace("R$ ", "");

export const COR = { receita: "#0a7bb8", despesa: "#d1495b", resultado: "#18181b", previsto: "#9ccbe6", previstoDesp: "#efb3bd" };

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

export const COR_GRUPO: Record<string, string> = {
  "Elenco": "#0a7bb8",
  "Comissão técnica": "#063b5c",
  "Prestadores permanentes": "#5bb6e3",
  "Outras despesas": "#a1a1aa",
};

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
