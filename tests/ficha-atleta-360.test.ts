import {describe,it,expect} from "vitest";
import {indicadoresAtleta,custoPorMinuto,custoPorRefeicao,somaConhecida,podeCustoAtleta,podeNutriAtleta,Participacao,Porcao,type FolhaAtleta,type MinutagemAtleta} from "@/lib/futebol/ficha-360";
import {sugestoesPerfil,interpretar} from "@/lib/assistente/roteamento";
const folha:FolhaAtleta={id:"f1",mes:"2027-01",remuneracao:9000,componentes:{clt:3000,imagem:5000,moradia:1000},a_pagar:9000,fechado:true};
const jogo:MinutagemAtleta={jogo_id:"j1",data:"2027-01-10",adversario:"Teste",competicao:"Teste",situacao:"titular",minutos:90,gols:1,assistencias:null};
describe("Ficha 360: indicadores com fontes oficiais",()=>{
 it("custo por minuto e por jogo usa a mesma competência, sem somar contrato ou GPS",()=>{
  const k=indicadoresAtleta([folha,{...folha,mes:"2027-02",remuneracao:10000}],[jogo,{...jogo,jogo_id:"j2",data:"2027-02-02",minutos:30}],[{jogo_id:"j1",data:jogo.data},{jogo_id:"j2",data:"2027-02-02"}],"2027-01");
  expect(k).toMatchObject({remun:9000,minutos:90,cobertura:true,custoMinuto:100,custoJogo:9000,temporadaMin:120,remuneracaoTemporada:19000,gols:2,assistencias:null});
 });
 it("não calcula eficiência quando a minutagem está incompleta",()=>{
  expect(indicadoresAtleta([folha],[jogo],[{jogo_id:"j1",data:jogo.data},{jogo_id:"j2",data:"2027-01-15"}],"2027-01")).toMatchObject({cobertura:false,custoMinuto:null,custoJogo:null});
  expect(indicadoresAtleta([],[jogo],[{jogo_id:"j1",data:jogo.data}],"2027-01").custoMinuto).toBeNull();
  expect(custoPorMinuto(9000,0)).toBeNull();
  expect(indicadoresAtleta([],[],[],"2027-01").remun).toBeNull();
 });
 it("porção custa apenas o rateio dos insumos conhecidos de produção confirmada",()=>{
  expect(custoPorRefeicao([20,30,50],20)).toBe(5);
  expect(custoPorRefeicao([20,null],20)).toBeNull();
  expect(custoPorRefeicao([100],0)).toBeNull();
  expect(somaConhecida([5,null])).toBeNull();expect(somaConhecida([])).toBeNull();
 });
 it("não confunde atleta não utilizado com falta de dados",()=>{
  expect(Participacao.safeParse({atleta_id:1,situacao:"reserva_nao_utilizado",minutos:0,gols:null,assistencias:null}).success).toBe(true);
  expect(Participacao.safeParse({atleta_id:1,situacao:"titular",minutos:0,gols:0,assistencias:0}).success).toBe(false);
  expect(Participacao.safeParse({atleta_id:1,situacao:"nao_relacionado",minutos:10,gols:0,assistencias:0}).success).toBe(false);
  expect(Porcao.safeParse({atleta_id:1,porcoes:1}).success).toBe(true);expect(Porcao.safeParse({atleta_id:1,porcoes:11}).success).toBe(false);
 });
 it("salário e custos são restritos à presidência/admin; leitura nutricional não libera edição",()=>{
  expect(podeCustoAtleta("presidencia")).toBe(true);expect(podeCustoAtleta("executivo")).toBe(false);expect(podeCustoAtleta("comissao")).toBe(false);
  expect(podeNutriAtleta("presidencia")).toBe(true);expect(podeNutriAtleta("cozinha")).toBe(false);
  expect(sugestoesPerfil("presidencia").slice(0,2).map(x=>x.id)).toEqual(["elenco","atleta"]);
  expect(interpretar({pergunta:"elenco"},"presidencia")).toMatchObject({id:"elenco",motivo:"reconhecido"});
 });
});
