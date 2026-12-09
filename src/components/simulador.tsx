"use client";
import { useMemo, useState } from "react";
import { custoItem, PARAMETROS_PADRAO, totaisPlano, type ItemPlano, type Parametros } from "@/lib/folha/planilha";
import { moeda } from "@/lib/format";

type Bicho = { ordem: number; jogo: string | null; adversario: string | null; local: string | null; vitoria: number | null; empate: number | null };
const BLOCOS = ["Prestadores permanentes", "Comissão técnica", "Elenco"] as const;

export function Simulador({ itensIniciais, bicho }: { itensIniciais: ItemPlano[]; bicho: Bicho[] }) {
  const [p, setP] = useState<Parametros>(PARAMETROS_PADRAO);
  const [itens, setItens] = useState(itensIniciais);
  const [vitorias, setVitorias] = useState(Math.ceil(bicho.length / 2));
  const [empates, setEmpates] = useState(Math.floor(bicho.length / 4));
  const t = useMemo(() => totaisPlano(itens, p), [itens, p]);
  const campo = (k: keyof Parametros, label: string, sufixo: string) => (
    <label>{label}
      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input type="number" step="0.01" min={0} value={p[k]} onChange={(e) => setP({ ...p, [k]: Number(e.target.value) || 0 })} style={{ width: "100%" }} />
        <span className="small muted">{sufixo}</span>
      </span>
    </label>
  );
  const editar = (idx: number, k: "salario" | "quantidade", v: number) => setItens(itens.map((x, i) => (i === idx ? { ...x, [k]: Math.max(k === "quantidade" ? 1 : 0, v) } : x)));
  const maxBicho = bicho.reduce((a, b) => a + (b.vitoria ?? 0), 0);
  const porJogoV = bicho.length ? maxBicho / bicho.length : 0;
  const porJogoE = bicho.filter((b) => b.empate).length ? bicho.reduce((a, b) => a + (b.empate ?? 0), 0) / bicho.filter((b) => b.empate).length : 0;
  const cenarioBicho = Math.min(vitorias, bicho.length) * porJogoV + Math.min(empates, Math.max(0, bicho.length - vitorias)) * porJogoE;

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head"><h2>Premissas</h2><button className="btn btn-ghost btn-sm" onClick={() => { setP(PARAMETROS_PADRAO); setItens(itensIniciais); }}>Voltar aos valores da planilha</button></div>
        <div className="form-row">
          {campo("fgts", "FGTS", "%")}{campo("decimo", "13º proporcional", "%")}{campo("ferias", "Férias proporcionais", "%")}{campo("bdi", "BDI terceirização", "%")}
        </div>
        <div className="form-row" style={{ marginTop: 10 }}>
          {campo("mesesPermanentes", "Permanentes", "meses")}{campo("mesesComissao", "Comissão técnica", "meses")}{campo("mesesGoiano", "Elenco no Goiano", "meses")}{campo("mesesSerieD", "Elenco na Série D", "meses")}
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>A insalubridade de cada função vem da planilha. Salário e quantidade podem ser alterados nas tabelas abaixo para testar cenários; nada é gravado.</p>
      </div>

      <div className="grid grid-4">
        <div className="card kpi"><span className="kpi-label">Custo mensal (salários)</span><span className="kpi-value">{moeda(t.mensal.salario)}</span></div>
        <div className="card kpi" style={{ "--kpi-color": "#063b5c" } as React.CSSProperties}><span className="kpi-label">Custo mensal com encargos</span><span className="kpi-value">{moeda(t.mensal.comEncargos)}</span></div>
        <div className="card kpi" style={{ "--kpi-color": "#986400" } as React.CSSProperties}><span className="kpi-label">Temporada completa</span><span className="kpi-value">{moeda(t.temporada.total + cenarioBicho)}</span><span className="kpi-foot">Com encargos e premiação do cenário</span></div>
        <div className="card kpi" style={{ "--kpi-color": "#147d53" } as React.CSSProperties}><span className="kpi-label">Premiação no cenário</span><span className="kpi-value">{moeda(cenarioBicho)}</span><span className="kpi-foot">{bicho.length} jogos previstos</span></div>
      </div>

      <div className="card table-wrap">
        <div className="card-head"><h2>Resumo por grupo</h2></div>
        <table>
          <thead><tr><th>Grupo</th><th className="num">Salários/mês</th><th className="num">Com encargos/mês</th><th className="num">Terceirizado/mês (BDI)</th><th className="num">Meses</th><th className="num">Na temporada</th></tr></thead>
          <tbody>
            <tr><td>Prestadores permanentes</td><td className="num">{moeda(t.perm.salario)}</td><td className="num">{moeda(t.perm.comEncargos)}</td><td className="num">{moeda(t.perm.terceirizado)}</td><td className="num">{p.mesesPermanentes}</td><td className="num">{moeda(t.temporada.permanentes)}</td></tr>
            <tr><td>Comissão técnica</td><td className="num">{moeda(t.com.salario)}</td><td className="num">{moeda(t.com.comEncargos)}</td><td className="num">{moeda(t.com.terceirizado)}</td><td className="num">{p.mesesComissao}</td><td className="num">{moeda(t.temporada.comissao)}</td></tr>
            <tr><td>Elenco (Goiano)</td><td className="num" rowSpan={2}>{moeda(t.el.salario)}</td><td className="num" rowSpan={2}>{moeda(t.el.comEncargos)}</td><td className="num" rowSpan={2}>-</td><td className="num">{p.mesesGoiano}</td><td className="num">{moeda(t.temporada.elencoGoiano)}</td></tr>
            <tr><td>Elenco (Série D)</td><td className="num">{p.mesesSerieD}</td><td className="num">{moeda(t.temporada.elencoSerieD)}</td></tr>
          </tbody>
          <tfoot><tr><td>Total</td><td className="num">{moeda(t.mensal.salario)}</td><td className="num">{moeda(t.mensal.comEncargos)}</td><td /><td /><td className="num">{moeda(t.temporada.total)}</td></tr></tfoot>
        </table>
      </div>

      {BLOCOS.map((b) => (
        <div key={b} className="card table-wrap">
          <div className="card-head"><h2>{b}</h2></div>
          <table>
            <thead><tr><th>Função</th><th className="num">Salário</th><th className="num">Insalubridade</th><th className="num">Qtd.</th><th className="num">Custo/mês c/ encargos</th><th>Observação</th></tr></thead>
            <tbody>
              {itens.map((x, idx) => x.bloco !== b ? null : (
                <tr key={idx}>
                  <td>{x.funcao}</td>
                  <td className="num"><input type="number" min={0} step={100} value={x.salario} onChange={(e) => editar(idx, "salario", Number(e.target.value))} style={{ width: 110, textAlign: "right" }} aria-label={`Salário ${x.funcao}`} /></td>
                  <td className="num">{x.insalubridadePct}%</td>
                  <td className="num"><input type="number" min={1} value={x.quantidade} onChange={(e) => editar(idx, "quantidade", Number(e.target.value))} style={{ width: 64, textAlign: "right" }} aria-label={`Quantidade ${x.funcao}`} /></td>
                  <td className="num">{moeda(custoItem(x, p).comEncargos)}</td>
                  <td className="small muted">{x.observacao ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {bicho.length > 0 && (
        <div className="card">
          <div className="card-head"><h2>Premiação por jogo (bicho)</h2><span className="card-note">Valores da aba BICHO</span></div>
          <div className="form-row" style={{ maxWidth: 420 }}>
            <label>Vitórias no cenário<input type="number" min={0} max={bicho.length} value={vitorias} onChange={(e) => setVitorias(Number(e.target.value) || 0)} /></label>
            <label>Empates no cenário<input type="number" min={0} max={bicho.length} value={empates} onChange={(e) => setEmpates(Number(e.target.value) || 0)} /></label>
          </div>
          <p className="small" style={{ marginTop: 8 }}>Se vencer todos os {bicho.length} jogos: <b>{moeda(maxBicho)}</b>. Média de {moeda(porJogoV)} por vitória e {moeda(porJogoE)} por empate.</p>
        </div>
      )}
    </div>
  );
}
