import { describe, expect, it } from "vitest";
import { inicioPorPerfil } from "@/lib/inicio";
import { modulosDo } from "@/lib/modulos";
import type { Perfil } from "@/lib/permissoes";

const principais = {
  vice: "/rotina",
  tesouraria: "/rotina",
  auxiliar: "/rotina",
  supervisor: "/rotina",
  pagamentos: "/rotina",
  admin: "/usuarios",
  presidencia: "/financeiro",
  financeiro: "/financeiro/contas-a-pagar",
  executivo: "/futebol/profissional",
  comissao: "/futebol/programacao",
  saude: "/dm",
  fisioterapia:"/fisioterapia",
  fisiologia: "/fisiologia/bem-estar",
  compras: "/compras/necessidades",
  almoxarifado: "/estoque/entrada",
  juridico: "/juridico/minutas",
  administrativo: "/patrimonio/manutencoes",
  comercial: "/comercial/funil",
  nutricao: "/nutricao/cardapios",
  cozinha: "/nutricao/cozinha",
} satisfies Record<Perfil, string>;

describe("Início por perfil", () => {
  it.each(Object.entries(principais) as [Perfil, string][])("%s abre os atalhos da sua operação", (perfil, principal) => {
    const inicio = inicioPorPerfil(perfil, true);
    expect(inicio.atalhos[0]?.href).toBe(principal);
    const permitidas = new Set(modulosDo(perfil).filter((m) => !m.implantacao).flatMap((m) =>
      m.grupos.flatMap((g) => g.telas.filter((t) => !t.breve).map((t) => t.href)),
    ));
    expect(inicio.atalhos.every((t) => permitidas.has(t.href))).toBe(true);
  });

  it("omite atalhos do Profissional quando a comissão não tem o vínculo", () => {
    const atalhos = inicioPorPerfil("comissao", false).atalhos.map((t) => t.href);
    expect(atalhos[0]).toBe("/futebol/programacao");
    expect(atalhos).not.toContain("/futebol");
    expect(atalhos).not.toContain("/futebol/profissional");
  });

  it("prioriza elenco, scouting, disponibilidade e custos na home do executivo", () => {
    const inicio = inicioPorPerfil("executivo", true);
    expect(inicio.atalhos.slice(0, 4).map((t) => [t.href, t.label])).toEqual([
      ["/futebol/profissional", "Elenco profissional"],
      ["/scouting", "Central de scouting"],
      ["/saude/disponibilidade", "Disponibilidade"],
      ["/futebol/montagem", "Custos do elenco por posição"],
    ]);
    expect(inicio.atalhos.some((t) => t.href === "/saude/disponibilidade")).toBe(true);
    expect(inicio.atalhos.some((t) => t.href === "/fisiologia/bem-estar")).toBe(true);
    expect(inicio.atalhos.some((t) => t.href === "/futebol/programacao")).toBe(true);
    expect(inicio.atalhos[4]).toMatchObject({href:"/operacao",label:"Operação de partidas e checklist"});
    expect(inicio.areasDeAlerta[0]).toBe("Operação de partidas");
  });

  it("separa o trabalho da cozinha do acompanhamento individual da nutrição", () => {
    const cozinha = inicioPorPerfil("cozinha", false).atalhos.map((t) => t.href);
    expect(cozinha).toContain("/nutricao/cardapios");
    expect(cozinha).not.toContain("/nutricao/suplementacao");
    expect(cozinha).not.toContain("/nutricao/atletas");
    expect(inicioPorPerfil("nutricao", false).atalhos.map((t) => t.href)).toContain("/nutricao/atletas");
  });
});
