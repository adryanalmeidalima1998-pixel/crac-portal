/** PDF da montagem do elenco para a presidência: capa, campinho com o custo por posição e o detalhamento das vagas. */
import "server-only";
import { Line, Path, Rect, Svg, Circle, Text, View } from "@react-pdf/renderer";
import { BarrasH, C, Capa, Documento, Kpis, Pagina, Secao, Tabela, Titulo, s, type Coluna } from "./kit";
import { moeda } from "@/lib/format";
import { custoVaga, PAPEIS, POSICOES, resumir, type Vaga } from "@/lib/futebol/montagem";
import type { Montagem } from "../futebol/montagem";

const mil = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : moeda(v));
const COR_SETOR: Record<string, string> = {
  Goleiros: C.ouro, Laterais: "#2a9d8f", Zagueiros: C.marinho, Volantes: C.azul, Meia: "#6a4c93", Extremas: "#e76f51", Centroavante: C.vermelho,
};

/** Campo horizontal (ataque para a direita) com um cartão por posição. */
function Campinho({ r, largura }: { r: ReturnType<typeof resumir>; largura: number }) {
  const altura = Math.round((largura * 68) / 105);
  const cw = 90, ch = 60, m = 0.035;
  const px = (x: number) => largura * (m + (1 - 2 * m) * (x / 100));
  const py = (y: number) => altura * (m + (1 - 2 * m) * (y / 100));
  const sx = (x: number) => (x / 105) * largura, sy = (y: number) => (y / 68) * altura;
  return (
    <View style={{ width: largura, height: altura, position: "relative", borderRadius: 8, overflow: "hidden" }}>
      <Svg width={largura} height={altura} style={{ position: "absolute", top: 0, left: 0 }}>
        {Array.from({ length: 11 }).map((_, i) => <Rect key={i} x={(largura / 11) * i} y={0} width={largura / 11 + 0.5} height={altura} fill={i % 2 ? "#0d7a58" : "#0b6e4f"} />)}
        <Rect x={sx(1.5)} y={sy(1.5)} width={sx(102)} height={sy(65)} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1} fill="none" />
        <Line x1={sx(52.5)} y1={sy(1.5)} x2={sx(52.5)} y2={sy(66.5)} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1} />
        <Circle cx={sx(52.5)} cy={sy(34)} r={sx(9.15)} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1} fill="none" />
        <Rect x={sx(1.5)} y={sy(13.85)} width={sx(16.5)} height={sy(40.3)} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1} fill="none" />
        <Rect x={sx(87)} y={sy(13.85)} width={sx(16.5)} height={sy(40.3)} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1} fill="none" />
        <Rect x={sx(1.5)} y={sy(24.85)} width={sx(5.5)} height={sy(18.3)} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1} fill="none" />
        <Rect x={sx(98)} y={sy(24.85)} width={sx(5.5)} height={sy(18.3)} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={1} fill="none" />
        <Path d={`M ${sx(96)} ${sy(4)} L ${sx(101)} ${sy(4)}`} stroke="#ffffff" strokeOpacity={0.5} strokeWidth={1} />
      </Svg>
      <Text style={{ position: "absolute", right: 10, top: 6, fontSize: 6, color: "#ffffff", opacity: 0.8, textTransform: "uppercase", letterSpacing: 0.8 }}>ataque →</Text>
      {POSICOES.map((p) => {
        const pp = r.porPosicao.find((x) => x.id === p.id)!;
        const left = Math.min(largura - cw - 4, Math.max(4, px(p.x) - cw / 2));
        const top = Math.min(altura - ch - 4, Math.max(4, py(p.y) - ch / 2));
        return (
          <View key={p.id} style={{ position: "absolute", left, top, width: cw, backgroundColor: "#ffffff", borderRadius: 5, borderTopWidth: 2.5, borderTopColor: COR_SETOR[p.setor] ?? C.azul, paddingVertical: 4, paddingHorizontal: 6 }}>
            <Text style={{ fontSize: 5.8, fontWeight: 900, color: C.marinho, textTransform: "uppercase", letterSpacing: 0.4 }}>{p.nome}</Text>
            <Text style={{ fontSize: 10.5, fontWeight: 900, marginTop: 1.5, letterSpacing: -0.2 }}>{moeda(pp.total)}</Text>
            {pp.vagas.map((v) => (
              <View key={v.ordem} style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 1 }}>
                <Text style={{ fontSize: 5.8, color: C.cinza }}>{PAPEIS[v.papel]}</Text>
                <Text style={{ fontSize: 5.8, color: custoVaga(v) ? C.tinta : C.vermelho }}>{custoVaga(v) ? mil(custoVaga(v)) : "sem valor"}</Text>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

type LinhaDet = { pos: string; papel: string; v: Vaga; subtotal: number | null };

export function MontagemPdf({ m, gerado }: { m: Montagem; gerado: string }) {
  const r = resumir(m.vagas);
  const prof = r.porPosicao;
  const linhas: LinhaDet[] = prof.flatMap((p) => p.vagas.map((v, i) => ({ pos: i === 0 ? p.nome : "", papel: PAPEIS[v.papel], v, subtotal: i === 0 ? p.total : null })));
  const base = m.vagas.filter((v) => v.papel === "base");
  const col: Coluna<LinhaDet>[] = [
    { titulo: "Posição", largura: 1.4, valor: (x) => x.pos, estilo: () => ({ fontWeight: 700 }) },
    { titulo: "Vaga", largura: 1, valor: (x) => x.papel },
    { titulo: "Salário", num: true, valor: (x) => moeda(x.v.salario) },
    { titulo: "Moradia", num: true, valor: (x) => moeda(x.v.moradia) },
    { titulo: "Comissão", num: true, valor: (x) => moeda(x.v.comissao) },
    { titulo: "Total da vaga", num: true, valor: (x) => moeda(custoVaga(x.v)), estilo: (x) => (custoVaga(x.v) ? { fontWeight: 700 } : { color: C.vermelho }) },
    { titulo: "Total da posição", num: true, valor: (x) => (x.subtotal === null ? "" : moeda(x.subtotal)), estilo: () => ({ fontWeight: 900, color: C.marinho }) },
  ];
  const periodo = `Temporada ${m.temporada} · cenário "${m.nome}"`;
  const pendentes = prof.flatMap((p) => p.vagas.filter((v) => custoVaga(v) === 0).map((v) => `${PAPEIS[v.papel].toLowerCase()} de ${p.nome.toLowerCase()}`));
  return (
    <Documento titulo={`Montagem do elenco - ${m.nome}`}>
      <Capa titulo="Montagem do elenco" subtitulo={`Estimativa de custo · temporada ${m.temporada}`} periodo={`Cenário: ${m.nome}`} gerado={gerado}
        destaques={[
          { rotulo: "Custo mensal do elenco", valor: moeda(r.total), nota: `${r.atletas} vagas · titulares ${moeda(r.titulares)}` },
          { rotulo: "Média por atleta", valor: moeda(r.media), nota: r.semValor ? `${r.semValor} vaga(s) ainda sem valor` : "todas as vagas com valor" },
          m.meses ? { rotulo: `Projeção em ${m.meses} meses`, valor: moeda(r.total * m.meses), nota: "custo mensal × meses de contrato" }
            : { rotulo: "Maior custo", valor: r.maiorPosicao ? moeda(r.maiorPosicao.total) : "-", nota: r.maiorPosicao?.nome ?? undefined },
        ]} />
      <Pagina relatorio="Montagem do elenco" periodo={periodo} gerado={gerado} paisagem>
        <Titulo kicker="Estimativa por posição · 4-2-3-1">Custo do elenco no campo</Titulo>
        <View style={{ flexDirection: "row", gap: 14 }}>
          <Campinho r={r} largura={520} />
          <View style={{ flex: 1, gap: 8 }}>
            <Kpis colunas={1} itens={[
              { rotulo: "Custo mensal", valor: moeda(r.total), nota: `salários ${moeda(r.salario)}`, cor: C.azul },
              m.meses ? { rotulo: `Projeção · ${m.meses} meses`, valor: moeda(r.total * m.meses), cor: C.marinho } : { rotulo: "Titulares x reservas", valor: `${moeda(r.titulares)}`, nota: `reservas ${moeda(r.total - r.titulares)}`, cor: C.marinho },
            ]} />
            <View style={[s.card, { padding: 10 }]}>
              <Text style={[s.h2, { fontSize: 8, marginBottom: 6 }]}>Por setor</Text>
              <BarrasH larguraRotulo={36} itens={r.porSetor.map((x) => ({ rotulo: x.setor, valor: x.total, cor: COR_SETOR[x.setor], extra: `${x.pct.toLocaleString("pt-BR")}%` }))} formato={mil} />
            </View>
          </View>
        </View>
        <Text style={[s.nota, { marginTop: 10 }]}>
          Valores mensais por vaga (salário + moradia + comissão). Estimativa de planejamento, sem nomes de atletas.
          {m.observacao ? ` Premissas: ${m.observacao}` : ""}
        </Text>
      </Pagina>
      <Pagina relatorio="Montagem do elenco" periodo={periodo} gerado={gerado}>
        <Titulo kicker="Detalhamento">Vagas por posição</Titulo>
        <Tabela colunas={col} linhas={linhas} total={["Total do elenco", `${r.atletas} vagas`, moeda(r.salario), moeda(r.moradia), moeda(r.comissao), moeda(r.total), moeda(r.total)]} />
        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }} wrap={false}>
          {r.porSetor.map((x) => (
            <View key={x.setor} style={{ flex: 1, borderTopWidth: 2.5, borderTopColor: COR_SETOR[x.setor], paddingTop: 4 }}>
              <Text style={{ fontSize: 6, fontWeight: 700, color: C.cinza, textTransform: "uppercase" }}>{x.setor}</Text>
              <Text style={{ fontSize: 9, fontWeight: 900, marginTop: 2 }}>{mil(x.total)}</Text>
              <Text style={{ fontSize: 6, color: C.cinza }}>{x.pct.toLocaleString("pt-BR")}% · {x.atletas} vaga(s)</Text>
            </View>
          ))}
        </View>
        {base.length ? (
          <Secao titulo="Atletas da base" nota="Fora do total do elenco profissional" style={{ marginTop: 12 }}>
            {base.map((v) => <Text key={v.posicao} style={{ fontSize: 7.5, marginBottom: 2 }}>{POSICOES.find((p) => p.id === v.posicao)?.nome}: {moeda(custoVaga(v))} por mês</Text>)}
          </Secao>
        ) : null}
        {pendentes.length ? (
          <Secao titulo="Pontos em aberto" style={{ marginTop: 12 }}>
            <Text style={{ fontSize: 7.5 }}>Vaga(s) prevista(s) ainda sem valor: {pendentes.join(", ")}.</Text>
            {r.moradia === 0 && r.comissao === 0 ? <Text style={{ fontSize: 7.5, marginTop: 3 }}>Moradia e comissão ainda não foram estimadas: o total reflete só os salários.</Text> : null}
          </Secao>
        ) : r.moradia === 0 && r.comissao === 0 ? (
          <Secao titulo="Pontos em aberto" style={{ marginTop: 12 }}><Text style={{ fontSize: 7.5 }}>Moradia e comissão ainda não foram estimadas: o total reflete só os salários.</Text></Secao>
        ) : null}
      </Pagina>
    </Documento>
  );
}
