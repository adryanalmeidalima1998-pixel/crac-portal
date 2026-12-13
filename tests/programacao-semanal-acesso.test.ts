import {describe,it,expect,vi,beforeEach} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/server/entidades",()=>({idsEntidades:vi.fn()}));
vi.mock("@/server/futebol/elenco",()=>({minhasEquipes:vi.fn(),podeFut:(u:{perfil:string})=>["admin","executivo","comissao"].includes(u.perfil),ErroFutebol:Error}));
vi.mock("@/server/db",()=>({one:vi.fn(),query:vi.fn(),transaction:vi.fn()}));
import {acessoProgramacao,salvarProgramacao} from "@/server/futebol/programacao-semanal";
import {minhasEquipes} from "@/server/futebol/elenco";
import {idsEntidades} from "@/server/entidades";
import {one,transaction} from "@/server/db";
import type {Usuario} from "@/server/auth";
const e={id:"pro",entidade_id:"crac"};
const u=(perfil:Usuario["perfil"]):Usuario=>({id:"user",nome:"Teste",email:"teste@test.invalid",perfil,trocar_senha:false});
beforeEach(()=>{vi.clearAllMocks();vi.mocked(minhasEquipes).mockResolvedValue([]);vi.mocked(idsEntidades).mockResolvedValue(["crac"]);vi.mocked(one).mockResolvedValue(e as never);});
describe("Acesso restrito à rotina compartilhada",()=>{
 it("comissão sem equipe do próprio CNPJ edita a rotina, mas não o calendário esportivo",async()=>{expect(await acessoProgramacao(u("comissao"),e)).toEqual({editar:true,calendario:false});});
 it("comissão base ou de outro CNPJ não edita",async()=>{vi.mocked(minhasEquipes).mockResolvedValue([{id:"base"}] as never);expect((await acessoProgramacao(u("comissao"),e)).editar).toBe(false);vi.mocked(minhasEquipes).mockResolvedValue([]);vi.mocked(idsEntidades).mockResolvedValue(["outro"]);expect((await acessoProgramacao(u("comissao"),e)).editar).toBe(false);});
 it("executivo vinculado edita ambos; financeiro não escreve",async()=>{vi.mocked(minhasEquipes).mockResolvedValue([{id:"pro"}] as never);expect(await acessoProgramacao(u("executivo"),e)).toEqual({editar:true,calendario:true});await expect(salvarProgramacao(u("financeiro"),{} as never)).rejects.toThrow("somente para consulta");expect(transaction).not.toHaveBeenCalled();});
});
