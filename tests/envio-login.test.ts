import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth", () => ({
  entrar: vi.fn(),
  sair: vi.fn(),
  trocarSenha: vi.fn(),
  sessaoDoPortal: vi.fn(),
}));

import { entrar, sair, trocarSenha, sessaoDoPortal } from "@/server/auth";
import { POST } from "@/app/api/auth/[acao]/route";

const portal = "https://crac-portal.vercel.app";

function enviar(acao: string, campos: Record<string, string> = {}, origin = portal) {
  const request = new Request(`${portal}/api/auth/${acao}`, {
    method: "POST", body: new URLSearchParams(campos), headers: { Origin: origin },
  });
  return POST(request, { params: Promise.resolve({ acao }) });
}

beforeEach(() => vi.resetAllMocks());

describe("Formulários de autenticação com endereço estável", () => {
  it("recusa envio de outro site antes de criar ou encerrar sessão", async () => {
    expect((await enviar("entrar", { email: "teste@example.org", senha: "SenhaTeste" }, "https://outro.example")).status).toBe(403);
    expect((await enviar("sair", {}, "https://outro.example")).status).toBe(403);
    expect(entrar).not.toHaveBeenCalled();
    expect(sair).not.toHaveBeenCalled();
  });

  it("envia credenciais sem depender de um identificador de build", async () => {
    vi.mocked(entrar).mockResolvedValue(true);
    const r = await enviar("entrar", { email: " teste@example.org ", senha: "SenhaTeste" });
    expect(entrar).toHaveBeenCalledWith("teste@example.org", "SenhaTeste");
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("/");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("compara a origem com o endereço visto no navegador atrás do proxy", async () => {
    vi.mocked(entrar).mockResolvedValue(true);
    const request = new Request("http://servidor-interno/api/auth/entrar", {
      method: "POST",
      body: new URLSearchParams({ email: "teste@example.org", senha: "SenhaTeste" }),
      headers: { Origin: portal, Host: "crac-portal.vercel.app", "X-Forwarded-Proto": "https" },
    });
    expect((await POST(request, { params: Promise.resolve({ acao: "entrar" }) })).status).toBe(303);
    expect(entrar).toHaveBeenCalledOnce();
  });

  it("devolve a mensagem de credenciais ao formulário sem expor os dados enviados", async () => {
    vi.mocked(entrar).mockResolvedValue(false);
    const r = await enviar("entrar", { email: "teste@example.org", senha: "SenhaTeste" });
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("/login?erro=credenciais");
  });

  it("devolve uma sessão expirada para o login sem alterar a senha", async () => {
    vi.mocked(sessaoDoPortal).mockResolvedValue(null);
    const r = await enviar("senha", { atual: "SenhaTeste", nova: "NovaSenha", confirmacao: "NovaSenha" });
    expect(r.headers.get("location")).toBe("/login");
    expect(trocarSenha).not.toHaveBeenCalled();
  });
});
