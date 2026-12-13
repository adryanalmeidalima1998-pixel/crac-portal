import {describe,it,expect} from "vitest";
import {EntradaProgramacao,inicioSemana,organizarSemana,semanaDias,horarioExibido,type ItemProgramacao} from "@/lib/futebol/programacao-semanal";
import {gerarPdfProgramacao} from "@/lib/futebol/programacao-pdf";
import {modulosDo} from "@/lib/modulos";
import {permite,type Perfil} from "@/lib/permissoes";
import {ferramentaAutorizada} from "@/lib/assistente/roteamento";
const inicio="2026-12-14",id="10000000-0000-4000-8000-000000000001";
const entrada={id:"",versao:0,chave_envio:id,inicio,datas:[inicio,"2026-12-16"],periodo:"manha",horario:"08:00",horario_texto:"",tipo:"refeicao",titulo:"Café da manhã",local:"CT",observacao:""};
const item:ItemProgramacao={id,data:inicio,periodo:"manha",horario:"08:00",horario_texto:null,tipo:"refeicao",titulo:"Café da manhã",local:"CT",observacao:null,origem:"manual",versao:1,status:null};
describe("Programação compartilhada",()=>{
 it("seleciona segunda-feira e rejeita data inválida",()=>{expect(inicioSemana("2026-12-20",inicio)).toBe(inicio);expect(inicioSemana("2026-02-30",inicio)).toBe(inicio);expect(semanaDias(inicio).at(-1)).toBe("2026-12-20");});
 it("registra repetição na semana e rejeita dia de fora, duplicidade, horas inválidas e alteração em lote",()=>{expect(EntradaProgramacao.safeParse(entrada).success).toBe(true);for(const d of [{datas:["2026-12-21"]},{datas:[inicio,inicio]},{horario:"25:00"},{horario_texto:"Após treino"},{id,versao:1},{datas:["2026-02-30"]}])expect(EntradaProgramacao.safeParse({...entrada,...d}).success).toBe(false);});
 it("ordena horário e período e conserva atividades sem horário",()=>{const x=organizarSemana(inicio,[{...item,id:"2",horario:null,horario_texto:"Após treino"},{...item,id:"3",periodo:"tarde"},item]);expect(x[0].itens.map(i=>i.id)).toEqual([id,"2","3"]);expect(horarioExibido(x[0].itens[1])).toBe("Após treino");expect(x).toHaveLength(7);});
 it("todos os perfis consultam a programação sem liberar rotas de elenco nem edição para outros",()=>{const perfis:Perfil[]=["admin","presidencia","financeiro","executivo","saude","comissao","administrativo","compras","almoxarifado","juridico","comercial","nutricao","cozinha","fisiologia"];for(const p of perfis){const telas=modulosDo(p).flatMap(m=>m.grupos.flatMap(g=>g.telas));expect(telas.some(t=>t.href==="/futebol/programacao")).toBe(true);expect(ferramentaAutorizada(p,"agenda")).toBe(true);expect(permite(p,"fut.futebol","programar")).toBe(["admin","executivo","comissao"].includes(p));if(!permite(p,"fut.futebol","ver"))expect(telas.some(t=>t.href==="/futebol/profissional")).toBe(false);}});
 it("PDF A4 paisagem e paginação de rotinas longas",()=>{const d=gerarPdfProgramacao(organizarSemana(inicio,[item]));expect(d.internal.pageSize.getWidth()).toBeGreaterThan(d.internal.pageSize.getHeight());expect(d.getNumberOfPages()).toBe(1);const longo=gerarPdfProgramacao(organizarSemana(inicio,Array.from({length:25},(_,j)=>({...item,id:String(j),observacao:"Orientação operacional detalhada para verificação."}))));expect(longo.getNumberOfPages()).toBeGreaterThan(1);});
});
