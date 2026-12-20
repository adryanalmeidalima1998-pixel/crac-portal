import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inicioPorPerfil } from "@/lib/inicio";
import { modulosDo } from "@/lib/modulos";
import { rotaInicialSaude } from "@/lib/rota-saude";
import type { Perfil } from "@/lib/permissoes";

const entradas: Record<Perfil, string | null> = {
  vice: null,
  tesouraria: null,
  auxiliar: null,
  supervisor: null,
  pagamentos: null,
  admin: "/dm",
  presidencia: "/saude/disponibilidade",
  financeiro: null,
  executivo: "/saude/disponibilidade",
  fisioterapia: "/fisioterapia",
  saude: "/dm",
  comissao: "/saude/disponibilidade",
  administrativo: null,
  compras: null,
  almoxarifado: null,
  juridico: null,
  comercial: null,
  nutricao: "/nutricao",
  cozinha: "/nutricao",
  fisiologia: "/saude/disponibilidade",
};

const perfis = Object.keys(entradas) as Perfil[];
const rotaExiste = (href: string) => {
  if(href==="/rotina")return existsSync(join(process.cwd(),"src","app","rotina","page.tsx"));
  const rota = href.split(/[?#]/)[0].replace(/\/$/, "") || "";
  return [".tsx", ".ts", ".jsx", ".js"].some((ext) =>
    existsSync(join(process.cwd(), "src", "app", "(app)", rota, "page" + ext)),
  );
};

describe("Rotas de entrada dos 20 perfis do Portal CRAC", () => {
  it.each(perfis)("o perfil %s possui início e atalhos com páginas existentes", (perfil) => {
    expect(rotaExiste("/")).toBe(true);
    const modulos = modulosDo(perfil);
    for (const modulo of modulos) {
      expect(rotaExiste(modulo.inicio), `Módulo ${modulo.id} do perfil ${perfil}: ${modulo.inicio}`).toBe(true);
      for (const grupo of modulo.grupos) {
        for (const tela of grupo.telas.filter((t) => !t.breve)) {
          expect(rotaExiste(tela.href), `Menu do perfil ${perfil}: ${tela.href}`).toBe(true);
        }
      }
    }
    for (const atalho of inicioPorPerfil(perfil, true).atalhos) {
      expect(rotaExiste(atalho.href), `Atalho inicial do perfil ${perfil}: ${atalho.href}`).toBe(true);
    }
  });

  it.each(Object.entries(entradas) as [Perfil, string | null][])(
    "/saude encaminha o perfil %s apenas para sua área autorizada",
    (perfil, esperado) => {
      expect(rotaInicialSaude(perfil)).toBe(esperado);
      if (esperado) expect(rotaExiste(esperado)).toBe(true);
    },
  );

  it("não exige permissão financeira para a primeira troca de senha", () => {
    const pagina = readFileSync(join(process.cwd(), "src", "app", "trocar-senha", "page.tsx"), "utf8");
    expect(pagina).toContain("await exigirLogin()");
    expect(pagina).not.toContain("exigirUsuario");
    expect(pagina).not.toContain("exigirArea");
  });

  it("mantém a página de entrada /saude para URLs antigas", () => {
    expect(rotaExiste("/saude")).toBe(true);
  });
});
