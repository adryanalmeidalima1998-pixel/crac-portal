import { afterEach, beforeEach, expect, it, vi } from "vitest";

const migrar = vi.hoisted(() => vi.fn(async (_url: string) => {}));
vi.mock("../scripts/migrate", () => ({ migrate: migrar }));
const codigo = process.exitCode;
const url = "postgresql://teste:exemplo@base.invalid:5432/qa";
beforeEach(() => {
  vi.resetModules();
  migrar.mockClear();
  vi.stubEnv("DATABASE_URL", url);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("MIGRAR_NO_BUILD", "1");
  vi.stubEnv("MIGRAR_DB_HOST", "base.invalid");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  process.exitCode = codigo;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it.each(["", "outra.invalid", "base.invalid:5432"])(
  "suspende sem falhar se o host autorizado for '%s'",
  async (host) => {
    vi.stubEnv("MIGRAR_DB_HOST", host);
    await import("../scripts/migrar-previa");
    expect(migrar).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(codigo);
    expect(console.warn).toHaveBeenCalledOnce();
    expect(console.warn).not.toHaveBeenCalledWith(
      expect.stringContaining("exemplo"),
    );
  },
);
it.each([
  ["VERCEL_ENV", "preview"],
  ["MIGRAR_NO_BUILD", "0"],
])("exige autorização em produção (%s)", async (k, v) => {
  vi.stubEnv(k, v);
  await import("../scripts/migrar-previa");
  expect(migrar).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(codigo);
});
it.each([
  "",
  "https://base.invalid",
  url + "?host=outra.invalid",
  url + "?hostaddr=127.0.0.1",
])("recusa conexão inválida ou ambígua %#", async (value) => {
  vi.stubEnv("DATABASE_URL", value);
  await import("../scripts/migrar-previa");
  expect(migrar).not.toHaveBeenCalled();
  expect(process.exitCode).toBe(1);
});
it("aplica no destino confirmado", async () => {
  await import("../scripts/migrar-previa");
  expect(migrar).toHaveBeenCalledExactlyOnceWith(url);
  expect(process.exitCode).toBe(codigo);
});
it("propaga a falha sem publicar segredos", async () => {
  migrar.mockRejectedValueOnce(new Error(url));
  await import("../scripts/migrar-previa");
  expect(migrar).toHaveBeenCalledOnce();
  expect(process.exitCode).toBe(1);
  expect(console.error).toHaveBeenCalledOnce();
  expect(console.error).not.toHaveBeenCalledWith(
    expect.stringContaining("exemplo"),
  );
});
