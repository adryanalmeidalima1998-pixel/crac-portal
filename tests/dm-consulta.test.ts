import { describe, expect, it, vi } from "vitest";
import { podeArea } from "@/lib/permissoes";
import type { Perfil } from "@/lib/permissoes";
import { modulosDo } from "@/lib/modulos";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({
  pode: (u: { perfil: Perfil }, area: Parameters<typeof podeArea>[1], nivel: Parameters<typeof podeArea>[2]) =>
    podeArea(u.perfil, area, nivel),
  registrar: vi.fn(async () => {}),
  usuarioAtual: vi.fn(),
}));
vi.mock("@/server/db", () => ({ queryDatasTexto: vi.fn() }));

import { usuarioAtual } from "@/server/auth";
import { rotaSaude } from "@/server/saude/sql";

const perfil = (perfil: Perfil) => ({ id: "teste", email: "teste@example.org", nome: "Teste", perfil, trocar_senha: false });

describe("DM restrito para Executivo e Presidência", () => {
  it.each(["executivo","presidencia"] as const)("limita %s à disponibilidade", (p) => {
    expect(podeArea(p, "dm")).toBe(false);
    expect(podeArea(p, "dm", "editar")).toBe(false);
    const modulo = modulosDo(p).find((m) => m.id === "saude")!;
    expect(modulo.inicio).toBe("/saude/disponibilidade");
    const telas = modulo.grupos.flatMap((g) => g.telas.map((t) => t.href));
    expect(telas).not.toContain("/dm");
    expect(telas).toContain("/saude/disponibilidade");
    expect(telas).not.toContain("/dm/materiais");
  });

  it.each(["dm", "historico", "recuperacao", "cmj", "pcr", "forca"])(
    "recusa consulta e POST, PUT e DELETE dos gestores em %s",
    async (recurso) => {
      const handler = vi.fn(async () => new Response("ok"));
      const rota = rotaSaude(handler, recurso);
      for (const p of ["executivo", "presidencia"] as const) {
        vi.mocked(usuarioAtual).mockResolvedValue(perfil(p));
        expect((await rota(new Request("https://portal.test/api/dm"), {})).status).toBe(404);
        for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
          expect((await rota(new Request("https://portal.test/api/dm", { method }), {})).status).toBe(404);
        }
      }
      expect(handler).toHaveBeenCalledTimes(0);
      vi.mocked(usuarioAtual).mockResolvedValue(perfil("comissao"));
      expect((await rota(new Request("https://portal.test/api/dm"), {})).status).toBe(404);
      vi.mocked(usuarioAtual).mockResolvedValue(perfil("saude"));
      expect((await rota(new Request("https://portal.test/api/dm", { method: "POST" }), {})).status).toBe(200);
    },
  );
});
