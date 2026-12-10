/** Etapa 10: regras puras da Fisiologia e da disponibilidade (sem banco). */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { camposCsv, lerCatapult, minutos, numero } from "@/lib/fisiologia/catapult";
import { acumular, cargaInterna, destaques, faixaBemEstar, inicioDaSemana, lerPlanilhaBemEstar, notaBemEstar } from "@/lib/fisiologia/regras";
import { avaliar, maturityOffset } from "@/lib/fisiologia/maturacao";
import { buildResolver, normName } from "@/lib/fisiologia/nomes";
import { situacaoDoAtleta, situacaoDoCaso } from "@/lib/saude/disponibilidade";

const csv = readFileSync(path.join(__dirname, "fixtures/catapult-teste.csv"), "utf8");

describe("CSV do Catapult", () => {
  it("lê o relatório em inglês com data, sessão inteira e blocos", () => {
    const a = lerCatapult(csv);
    if ("erro" in a) throw new Error(a.erro);
    expect(a.data).toBe("2026-12-08");
    expect(a.formato).toBe("EN");
    expect(a.goleiros).toBe(false);
    expect(a.blocos).toEqual(["Aquecimento", "Jogo reduzido"]);
    const tot = a.linhas.filter((l) => l.bloco === "");
    expect(tot.map((l) => l.nome)).toEqual(["Gabriel Souza", "R. Lima", "Caio Mendes Pereira", "Atleta Desconhecido"]);
    expect(tot[0]).toMatchObject({ distancia: 6120.5, hsr: 412.3, sprint: 88.1, n_sprints: 6, aceleracoes: 41, desaceleracoes: 38, vel_max: 30.4, duracao_min: 75 });
    expect(a.linhas.find((l) => l.bloco === "Aquecimento" && l.nome === "Gabriel Souza")!.vel_max).toBe(18.2); // vírgula decimal
  });
  it("lê o modelo em português com data AAAA-MM-DD (no Guarani virava data inválida)", () => {
    const pt = "Sessão,2026-12-09\nAtleta,Posição,Distância Total (m),HSR >20km/h (m),Sprint >25km/h (m),Nº Sprints,Acelerações,Desacelerações,Vel. Máxima (km/h)\nJoão,Zagueiro,5000,200,30,2,20,18,29.5";
    const a = lerCatapult(pt);
    if ("erro" in a) throw new Error(a.erro);
    expect(a).toMatchObject({ data: "2026-12-09", formato: "PT" });
    expect(a.linhas[0]).toMatchObject({ nome: "João", bloco: "", distancia: 5000, hsr: 200, vel_max: 29.5 });
  });
  it("recusa arquivo sem cabeçalho e lida com aspas e números", () => {
    expect(lerCatapult("a,b\n1,2")).toHaveProperty("erro");
    expect(camposCsv('"Silva, J.",10;x', ",")).toEqual(["Silva, J.", "10;x"]);
    expect(numero("1.234,5")).toBe(1234.5);
    expect(numero("")).toBe(0);
    expect(minutos("01:12:30")).toBe(72.5);
    expect(minutos("4350", true)).toBe(72.5);
  });
});

describe("acumulado e destaques", () => {
  const base = { posicao: null, n_sprints: 1, aceleracoes: 1, desaceleracoes: 1 };
  it("soma distâncias e esforços e guarda o pico de velocidade", () => {
    const r = acumular([
      { ...base, sessao_id: "s1", atleta_id: 1, nome: "A", distancia: 5000, hsr: 300, sprint: 50, vel_max: 30 },
      { ...base, sessao_id: "s2", atleta_id: 1, nome: "A", distancia: 4000, hsr: 100, sprint: 10, vel_max: 28 },
      { ...base, sessao_id: "s1", atleta_id: 2, nome: "B", distancia: 9500, hsr: 10, sprint: 0, vel_max: 25 },
    ]);
    expect(r.map((x) => [x.nome, x.distancia, x.hsr, x.vel_max, x.sessoes, x.n_sprints])).toEqual([["B", 9500, 10, 25, 1, 1], ["A", 9000, 400, 30, 2, 2]]);
  });
  it("destaques: top da métrica, sem zeros", () => {
    const l = [{ nome: "A", distancia: 1, hsr: 0, sprint: 0, n_sprints: 0, aceleracoes: 0, desaceleracoes: 0, vel_max: 0 }, { nome: "B", distancia: 3, hsr: 5, sprint: 0, n_sprints: 0, aceleracoes: 0, desaceleracoes: 0, vel_max: 0 }];
    const d = destaques(l, 5);
    expect(d.find((x) => x.chave === "distancia")!.top.map((x) => x.nome)).toEqual(["B", "A"]);
    expect(d.find((x) => x.chave === "hsr")!.top.map((x) => x.nome)).toEqual(["B"]);
    expect(d.find((x) => x.chave === "sprint")!.top).toEqual([]);
  });
  it("semana começa na segunda", () => {
    expect(inicioDaSemana("2026-12-10")).toBe("2026-12-07");
    expect(inicioDaSemana("2026-12-13")).toBe("2026-12-07");
    expect(inicioDaSemana("2026-12-07")).toBe("2026-12-07");
  });
});

describe("bem-estar e PSE", () => {
  it("nota e faixas iguais às do Guarani", () => {
    const bom = notaBemEstar({ sono: 9, horas_sono: 8, recuperacao: 9, urina: 2, dor: 0 });
    expect(bom).toBeCloseTo((0.9 + 8 / 9 + 0.9 + 0.75 + 1) / 5, 3);
    expect(faixaBemEstar(bom, 9)).toBe("apto");
    expect(faixaBemEstar(bom, 6)).toBe("atencao");
    expect(faixaBemEstar(notaBemEstar({ sono: 2, horas_sono: 4, recuperacao: 2, urina: 7, dor: 8 }))).toBe("critico");
    expect(cargaInterna(7, 80)).toBe(560);
    expect(cargaInterna(7, null)).toBeNull();
  });
  it("lê a planilha do formulário (pré e pós)", () => {
    const pre = 'Carimbo de data/hora,Atletas,Peso (kg),Como foi a qualidade do seu sono?,Quantas horas você dormiu na última noite?,Como você classifica sua recuperação?,Qual a coloração da sua urina?,QUal a graduação da sua dor,Local da Dor\n08/12/2026 07:10:00,Gabriel Souza,"72,5",8,7,8,3,2,Posterior de coxa\n,,,,,,,,\n09/12/2026 07:00:00,R. Lima,80,5,5,6,6,0,';
    const r = lerPlanilhaBemEstar(pre);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.momento).toBe("pre");
    expect(r.respostas[0]).toMatchObject({ nome: "Gabriel Souza", data: "2026-12-08", sono: 8, horas_sono: 7, recuperacao: 8, urina: 3, dor: 2, dor_local: "Posterior de coxa", peso: 72.5 });
    const pos = lerPlanilhaBemEstar("Carimbo de data/hora,Atleta,Qual sua percepção de esforço pós-treino ?\n08/12/2026 12:00:00,Gabriel Souza,7");
    if ("erro" in pos) throw new Error(pos.erro);
    expect(pos.momento).toBe("pos");
    expect(pos.respostas[0]).toMatchObject({ pse: 7, sono: null });
    expect(lerPlanilhaBemEstar("a,b\n1,2")).toHaveProperty("erro");
  });
});

describe("nomes entre fontes (nameMatch do Guarani)", () => {
  it("casa acento, ordem e abreviação; não casa nome diferente", () => {
    const r = buildResolver(["Gabriel Souza", "Rafael Lima", "Caio Mendes"]);
    expect(r.resolve("GABRIEL SOUZA")).toBe("Gabriel Souza");
    expect(r.resolve("R. Lima")).toBe("Rafael Lima");
    expect(r.resolve("Caio Mendes Pereira")).toBe("Caio Mendes");
    expect(r.resolve("Atleta Desconhecido")).toBe("");
    expect(normName("  João  Pedro ")).toBe("JOAO PEDRO");
  });
});

describe("maturação (Mirwald)", () => {
  it("calcula a distância do PVC, estado e timing", () => {
    const r = avaliar({ sexo: "Masculino", nascimento: "2011-06-01", data: "2026-12-01", estatura: 170, peso: 58, banco: 40, sentadoChao: 128 });
    if ("erro" in r) throw new Error(r.erro);
    expect(r.alturaSentado).toBe(88);
    expect(r.comprimentoPernas).toBe(82);
    expect(r.idade).toBeCloseTo(15.5, 1);
    const o = maturityOffset({ sexo: "Masculino", idade: r.idade, estatura: 170, peso: 58, alturaSentado: 88, comprimentoPernas: 82 })!;
    expect(r.dpvc).toBeCloseTo(o, 2);
    expect(r.idadePVC).toBeCloseTo(r.idade - r.dpvc, 1);
    expect(["PRÉ-PVC", "PVC", "PÓS-PVC"]).toContain(r.estado);
  });
});

describe("disponibilidade", () => {
  it("pelo status e estágio, com o valor fixado pelo DM tendo prioridade", () => {
    expect(situacaoDoCaso({ status: "Tratamento", estagio: "Fase Aguda", disponibilidade: null })).toBe("indisponivel");
    expect(situacaoDoCaso({ status: "Tratamento", estagio: "Transição", disponibilidade: null })).toBe("restrito");
    expect(situacaoDoCaso({ status: "Recovery", estagio: null, disponibilidade: null })).toBe("restrito");
    expect(situacaoDoCaso({ status: "Manutenção", estagio: null, disponibilidade: null })).toBe("disponivel");
    expect(situacaoDoCaso({ status: "Tratamento", estagio: "Fase Aguda", disponibilidade: "restrito" })).toBe("restrito");
  });
  it("vale o caso mais restritivo; previsão só quando restringe", () => {
    expect(situacaoDoAtleta([])).toEqual({ situacao: "disponivel", previsao_retorno: null });
    expect(situacaoDoAtleta([
      { status: "Manutenção", estagio: null, disponibilidade: null, previsao_retorno: "2027-01-30" },
      { status: "Tratamento", estagio: "Reabilitação", disponibilidade: null, previsao_retorno: "2026-12-20" },
    ])).toEqual({ situacao: "indisponivel", previsao_retorno: "2026-12-20" });
  });
});
