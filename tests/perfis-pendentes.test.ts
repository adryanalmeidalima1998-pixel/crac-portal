import { expect, it, vi } from "vitest";
import { restritos } from "@/lib/permissoes";
import {
  criarUsuarioAction,
  preparar,
  revisarUsuario,
} from "@/server/actions/usuarios";
import { transaction } from "@/server/db";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/auth", () => ({
  exigirEdicao: async () => ({ id: "admin", trocar_senha: false }),
}));
vi.mock("@/server/db", () => ({
  transaction: vi.fn(),
  query: async (sql: string) => {
    expect(sql).toContain("to_regclass('rotina_protocolos')");
    expect(sql).toContain("to_regclass('rotina_despachos')");
    return [{ pronto: false }];
  },
}));

it.each(restritos)(
  "bloqueia criação e troca para %s antes de 061",
  async (perfil) => {
    const f = new FormData();
    f.set("id", "8a46ccfa-81e3-4317-8710-94e0a140305d");
    f.set("nome", "Teste de perfil");
    f.set("email", "teste@example.test");
    f.set("perfil", perfil);
    expect((await criarUsuarioAction(null, f))?.erro).toContain("061");
    expect(await revisarUsuario("", f)).toContain("061");
    expect(transaction).not.toHaveBeenCalled();
  },
);
it("bloqueia o lote antes de 061", async () => {
  expect(await preparar([])).toContain("061");
  expect(transaction).not.toHaveBeenCalled();
});
