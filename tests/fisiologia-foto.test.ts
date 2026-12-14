import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/server/auth";
const mocks=vi.hoisted(()=>({usuarioAtual:vi.fn(),atletasFis:vi.fn(),one:vi.fn()}));
vi.mock("@/server/auth",()=>({usuarioAtual:mocks.usuarioAtual}));
vi.mock("@/server/fisiologia/comum",async()=>{const {permite}=await import("@/lib/permissoes");return {atletasFis:mocks.atletasFis,podeFis:(u:Usuario,a:"fisiologia")=>permite(u.perfil,"sau.saude",a)}});
vi.mock("@/server/db",()=>({one:mocks.one}));
import {GET} from "@/app/api/fisiologia/atletas/[id]/foto/route";
const req=(id="12")=>GET(new Request("https://example.invalid/api/fisiologia/atletas/"+id+"/foto"),{params:Promise.resolve({id})});
describe("Foto individual dos cards",()=>{
 beforeEach(()=>{vi.resetAllMocks();mocks.atletasFis.mockResolvedValue([12]);mocks.one.mockResolvedValue({mime:"image/png",dados:Buffer.from([1,2,3])});});
 it("rejeita visitante e perfis sem fisiologia",async()=>{
  mocks.usuarioAtual.mockResolvedValue(null);expect((await req()).status).toBe(401);
  mocks.usuarioAtual.mockResolvedValue({perfil:"financeiro"});expect((await req()).status).toBe(404);
  expect(mocks.one).not.toHaveBeenCalled();
 });
 it("confere ID e equipes antes de ler a foto",async()=>{
  mocks.usuarioAtual.mockResolvedValue({perfil:"comissao"});
  expect((await req("13")).status).toBe(404);
  expect((await req("12.1")).status).toBe(404);
  expect(mocks.one).not.toHaveBeenCalled();
  const resp=await req();expect(resp.status).toBe(200);
  expect(mocks.one.mock.calls[0][1]).toEqual([12]);
  expect(resp.headers.get("Cache-Control")).toBe("private, no-store");
 });
 it("permite fisiologia mesmo sem acesso à galeria e trata foto ausente",async()=>{
  mocks.usuarioAtual.mockResolvedValue({perfil:"fisiologia"});mocks.atletasFis.mockResolvedValue(null);
  expect((await req()).status).toBe(200);
  mocks.one.mockResolvedValue(null);expect((await req()).status).toBe(404);
 });
});
