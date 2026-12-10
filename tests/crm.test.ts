import { describe, expect, it } from "vitest";
import { acharCabecalhoCrm, alteracoes, chaveEmpresa, chaveOportunidade, converterLinhaCrm, lerEtapa, sugerirMapaCrm } from "@/lib/comercial/crm";
import { modulosDo } from "@/lib/modulos";

describe("planilha comercial", () => {
  it("etapas pelo texto da planilha", () => {
    expect(lerEtapa("Proposta enviada")).toBe("proposta");
    expect(lerEtapa("NEGOCIAÇÃO")).toBe("negociacao");
    expect(lerEtapa("fechado")).toBe("contratado");
    expect(lerEtapa("Sem interesse")).toBe("perdido");
    expect(lerEtapa("prospecção")).toBe("prospeccao");
    expect(lerEtapa("talvez")).toBeNull();
  });
  it("acha o cabeçalho e sugere as colunas pelos nomes reais", () => {
    const linhas = [["PLANILHA COMERCIAL"], ["Empresa", "CNPJ", "Contato", "Cota", "Status", "Valor (R$)", "Vendedor", "Próxima ação", "Retorno"]];
    expect(acharCabecalhoCrm(linhas)).toBe(1);
    expect(sugerirMapaCrm(linhas[1])).toMatchObject({ patrocinador: 0, documento: 1, contato: 2, cota: 3, etapa: 4, valor: 5, responsavel: 6, proximo_passo: 7, data_retorno: 8 });
  });
  it("valores em pt-BR, datas e células opcionais", () => {
    const mapa = { patrocinador: 0, valor: 1, data_retorno: 2, etapa: 3, contrapartidas: 4 };
    const ok = converterLinhaCrm(["Bom Preço", "R$ 1.234,56", "15/01/2027", "", "Placa; Camisa ;"], mapa, 2027);
    expect(ok).toMatchObject({ ok: true, dados: { valor: 1234.56, data_retorno: "2027-01-15", etapa: null, contrapartidas: ["Placa", "Camisa"], temporada: 2027 } });
    expect(converterLinhaCrm(["X", "45.500,50", "", "", ""], mapa, 2027)).toMatchObject({ dados: { valor: 45500.5, data_retorno: null } });
    expect(converterLinhaCrm(["", "10", "", "", ""], mapa, 2027)).toMatchObject({ ok: false, erros: ["Sem patrocinador."] });
    expect(converterLinhaCrm(["X", "dez mil", "32/13/2027", "talvez", ""], mapa, 2027)).toMatchObject({ ok: false, erros: [expect.stringMatching(/Valor/), expect.stringMatching(/Data/), expect.stringMatching(/Etapa/)] });
  });
  it("empresa repetida e chave de deduplicação", () => {
    expect(chaveEmpresa("Supermercado Bom Preço Ltda", null)).toBe(chaveEmpresa("SUPERMERCADO BOM PREÇO", null));
    expect(chaveEmpresa("Qualquer", "12345678000199")).toBe("doc:12345678000199");
    expect(chaveOportunidade("p1", " Master ", 2027)).toBe(chaveOportunidade("p1", "master", 2027));
    expect(chaveOportunidade("p1", "Master", 2027)).not.toBe(chaveOportunidade("p1", "Ouro", 2027));
  });
  it("célula vazia não apaga; etapa encerrada não volta pela planilha", () => {
    const atual = { etapa: "contratado" as const, valor: 100, contato_nome: "Ana", contato_email: null, contato_telefone: null, responsavel_nome: null, proximo_passo: null, data_retorno: "2027-01-01", observacoes: null };
    const linha = converterLinhaCrm(["X", "100,00", "", "negociação", ""], { patrocinador: 0, valor: 1, data_retorno: 2, etapa: 3 }, 2027);
    if (!linha.ok) throw new Error();
    expect(alteracoes(atual, linha.dados)).toEqual({});
    expect(alteracoes({ ...atual, etapa: "contato" }, linha.dados)).toEqual({ etapa: ["contato", "negociacao"] });
  });
  it("menu do Comercial", () => {
    const telas = (p: Parameters<typeof modulosDo>[0]) => modulosDo(p).find((m) => m.id === "comercial")?.grupos.flatMap((g) => g.telas.map((t) => t.href)) ?? [];
    expect(telas("comercial")).toEqual(expect.arrayContaining(["/comercial", "/comercial/funil", "/comercial/importar", "/comercial/importacoes"]));
    expect(telas("financeiro")).toContain("/comercial");
    expect(telas("financeiro")).not.toContain("/comercial/importar");
  });
});
