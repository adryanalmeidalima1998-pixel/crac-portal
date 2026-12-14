import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Usuario } from "@/server/auth";
import { permite, type Perfil } from "@/lib/permissoes";
const m=vi.hoisted(()=>({query:vi.fn(),atletasFis:vi.fn(),exigirAtleta:vi.fn(),transaction:vi.fn()}));
vi.mock("@/server/db",()=>({query:m.query,one:vi.fn(),transaction:m.transaction}));
vi.mock("@/server/fisiologia/comum",async()=>{
 const {permite}=await import("@/lib/permissoes");
 const podeFis=(u:Usuario,a:Parameters<typeof permite>[2])=>permite(u.perfil,"sau.saude",a);
 return {atletasFis:m.atletasFis,exigirAtleta:m.exigirAtleta,podeFis,
  exigirFis:(u:Usuario,a:Parameters<typeof permite>[2],msg?:string)=>{if(!podeFis(u,a))throw new Error(msg??"Sem acesso");},
  UUID:/^[0-9a-f-]+$/i};
});
vi.mock("@/server/fisiologia/gps",()=>({hashDe:vi.fn()}));
import { bemEstarDoDia,bemEstarDoAtleta,registrarBemEstar,BemEstarEntrada } from "@/server/fisiologia/bemestar";
const user=(perfil:Perfil):Usuario=>({perfil,id:"teste",nome:"Perfil teste",email:"teste@example.invalid",trocar_senha:false});
const dia="2027-01-01";
const pre={data:dia,atleta_id:42,nome:"Atleta fictício",equipe:"Profissional",momento:"pre",origem:"google",
 sono:null,horas_sono:null,recuperacao:null,urina:null,dor:null,dor_local:null,gastro:"Informação clínica legada",peso:null,pse:null,duracao_min:null,gps_min:null,
 prontidao:{fadiga:2,sono:4,dorMuscular:3,estresse:3,humor:5,urina:2,temDor:true,locais:["A - Abdome","D - Tornozelo Direito"]}};
const pos={...pre,momento:"pos",prontidao:null,pse:0,duracao_min:90};
describe("Leitura das respostas CRAC, sem abrir edição ou prontuário",()=>{
 beforeEach(()=>{vi.resetAllMocks();m.query.mockResolvedValue([pre,pos]);m.exigirAtleta.mockResolvedValue({id:42});m.atletasFis.mockResolvedValue([42]);});
 it("retorna as mesmas cinco notas, hidratação e dor para presidência, executivo, comissão, saúde, fisiologia e admin",async()=>{
  for(const perfil of ["presidencia","executivo","comissao","saude","fisiologia","admin"] as const){
   const u=user(perfil);
   const [l]=await bemEstarDoDia(u,dia);
   expect(l.pre?.crac).toEqual(pre.prontidao);
   expect(l.pre?.nota).toBe(17/25);
   expect(l.pos).toMatchObject({pse:0,duracao_min:90,carga:0});
   expect(l.pre?.gastro).toBe(permite(perfil,"sau.saude","bem_estar")?pre.gastro:null);
   const h=await bemEstarDoAtleta(u,42);
   expect(h[0].crac).toEqual(pre.prontidao);
  }
  expect(m.query.mock.calls[0][0]).toContain("b.atleta_id = ANY");
  expect(m.query.mock.calls[0][1]).toEqual([dia,[42]]);
 });
 it("rejeita edição pelos três perfis de consulta antes de tocar no banco; não abre para financeiro",async()=>{
  for(const perfil of ["presidencia","executivo","comissao"] as const)
   await expect(registrarBemEstar(user(perfil),BemEstarEntrada.parse({atleta_id:42,data:dia,momento:"pos",pse:5}))).rejects.toThrow("Registrar bem-estar");
  await expect(bemEstarDoDia(user("financeiro"),dia)).rejects.toThrow("Sem acesso");
  expect(m.transaction).not.toHaveBeenCalled();
  expect(m.query).not.toHaveBeenCalled();
 });
});
