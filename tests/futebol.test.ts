import { describe, expect, it } from "vitest";
import { assignSlots, pe, roleOf } from "@/lib/futebol/campograma";
import { addDias, focoDe, rotuloMD, segundaDe } from "@/lib/futebol/microciclo";
import { equipesVisiveis, idadeNaTemporada, movimentacao } from "@/lib/futebol/regras";
import { permite } from "@/lib/permissoes";
import { modulosDo } from "@/lib/modulos";

const PRO = { id: "p", codigo: "PRO", nome: "Profissional", tipo: "profissional" as const, idade_maxima: null };
const S20 = { id: "s20", codigo: "SUB20", nome: "Sub-20", tipo: "base" as const, idade_maxima: 20 };
const S17 = { id: "s17", codigo: "SUB17", nome: "Sub-17", tipo: "base" as const, idade_maxima: 17 };

describe("movimentação entre equipes", () => {
  it("Base para Profissional é promoção; o contrário é retorno; entre categorias de base, mudança de categoria", () => {
    expect(movimentacao(S20, PRO, { nascimento: "2007-03-10", temporada: 2027 })).toMatchObject({ ok: true, tipo: "promocao" });
    expect(movimentacao(PRO, S20, { nascimento: "2007-03-10", temporada: 2027 })).toMatchObject({ ok: true, tipo: "retorno" });
    expect(movimentacao(S17, S20, { nascimento: "2010-01-01", temporada: 2027 })).toMatchObject({ ok: true, tipo: "transferencia_interna" });
    expect(movimentacao(null, S20, { nascimento: null, temporada: 2027 })).toMatchObject({ ok: true, tipo: "cadastro" });
  });
  it("idade da categoria pelo ano de nascimento e mesma equipe na mesma temporada", () => {
    expect(idadeNaTemporada("2006-12-31", 2027)).toBe(21);
    expect(movimentacao(PRO, S20, { nascimento: "2006-12-31", temporada: 2027 })).toMatchObject({ ok: false, motivo: expect.stringMatching(/21 anos/) });
    expect(movimentacao(S20, S20, { nascimento: "2008-01-01", temporada: 2027, temporadaAtual: 2027 }).ok).toBe(false);
    expect(movimentacao(S20, S20, { nascimento: "2008-01-01", temporada: 2028, temporadaAtual: 2027 }).ok).toBe(true);
  });
  it("a comissão vê só as próprias equipes", () => {
    expect(equipesVisiveis([PRO, S20, S17], false, ["s20"]).map((e) => e.id)).toEqual(["s20"]);
    expect(equipesVisiveis([PRO, S20, S17], true, []).length).toBe(3);
  });
});

describe("microciclo e campograma (adaptados do Guarani e do Coach)", () => {
  it("semana começa na segunda e MD conta a partir do jogo", () => {
    expect(segundaDe("2026-12-10")).toBe("2026-12-07");
    expect(addDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(rotuloMD("2026-12-12", ["2026-12-13"])).toBe("MD-1");
    expect(rotuloMD("2026-12-13", ["2026-12-13"])).toBe("MD");
    expect(rotuloMD("2026-12-14", ["2026-12-13"])).toBe("MD+1");
    expect(focoDe("campo", "tatico")?.label).toBe("Tático");
    expect(focoDe("goleiros", "saidas")?.label).toBe("Saídas e cruzamentos");
  });
  it("posições do cadastro do CRAC caem na caixa certa do campo", () => {
    expect(roleOf("Lateral Esquerdo")).toMatchObject({ role: "LAT", side: "E" });
    expect(pe("Esquerdo")).toBe("esquerdo");
    const s = assignSlots([{ id: "1", position: "Goleiro", dominantFoot: null }, { id: "2", position: "Zagueiro", dominantFoot: "esquerdo" }, { id: "3", position: "Zagueiro", dominantFoot: "direito" },
      { id: "4", position: "Extremo Direito", dominantFoot: null }, { id: "5", position: "Centroavante", dominantFoot: null }]);
    expect(Object.fromEntries(s)).toEqual({ 1: "GOL", 2: "ZE", 3: "ZD", 4: "ED", 5: "CA" });
  });
});

describe("permissões do Futebol", () => {
  it("comissão programa e vê o Futebol, sem cadastrar nem ver todas as equipes; contratos só com o Jurídico", () => {
    expect(permite("comissao", "fut.futebol", "programar")).toBe(true);
    expect(permite("comissao", "fut.futebol", "ver_todas")).toBe(false);
    expect(permite("comissao", "fut.futebol", "cadastrar")).toBe(false);
    const telas = modulosDo("comissao").find((m) => m.id === "futebol")!.grupos.flatMap((g) => g.telas.map((t) => t.href));
    expect(telas).toEqual(["/futebol/profissional", "/futebol/base", "/futebol/programacao", "/futebol", "/futebol/treinos", "/futebol/exercicios"]);
    const exec = modulosDo("executivo").find((m) => m.id === "futebol")!.grupos.flatMap((g) => g.telas.map((t) => t.href));
    expect(exec).toEqual(expect.arrayContaining(["/elenco", "/futebol/equipes", "/juridico/contratos?tipo=imagem_atleta"]));
  });
});
