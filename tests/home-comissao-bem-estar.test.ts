import {describe,it,expect} from "vitest";
import {semanaPainel,resumirBemEstar,type EstadoAtleta,type RespostaDia} from "@/lib/futebol/home-comissao";
import {resumoBemEstar,type LinhaPainel} from "@/lib/fisiologia/painel-bem-estar";
import {modulosDo} from "@/lib/modulos";
import {permite,podeArea} from "@/lib/permissoes";
import {FUNCOES} from "@/lib/futebol/regras";

const atletas:EstadoAtleta[]=[{atleta_id:1,nome:"A",situacao:"disponivel",previsao_retorno:null,atualizado_em:null},{atleta_id:2,nome:"B",situacao:"restrito",previsao_retorno:null,atualizado_em:null},{atleta_id:3,nome:"C",situacao:"indisponivel",previsao_retorno:null,atualizado_em:null}];
const respostas:RespostaDia[]=[{atleta_id:1,nome:"A",pre:{nota:.4,faixa:"critico"},pos:null},{atleta_id:99,nome:"Outro",pre:{nota:.2,faixa:"critico"},pos:null}];
const linha:LinhaPainel={atleta_id:1,pre:{nota:.8,faixa:"apto",crac:{fadiga:4,sono:4,dorMuscular:4,estresse:4,humor:4,urina:2,temDor:false,locais:[]},sono:null,horas_sono:null,recuperacao:null,urina:null,dor:null},pos:{pse:5,duracao_min:60,carga:300}};
describe("Home da comissão e indicadores de bem-estar",()=>{
 it("no domingo prioriza a próxima semana e nos demais a semana atual",()=>{expect(semanaPainel("2026-12-13")).toBe("2026-12-14");expect(semanaPainel("2026-12-15")).toBe("2026-12-14");});
 it("não cobra pré dos indisponíveis, não conta outros atletas nem transforma ausências em críticos",()=>{const r=resumirBemEstar(atletas,respostas);expect(r.esperados).toBe(2);expect(r.respondeu).toBe(1);expect(r.pendentes).toEqual([{id:2,nome:"B"}]);expect(r.criticos.map(x=>x.atleta_id)).toEqual([1]);expect(resumirBemEstar(atletas,[]).criticos).toHaveLength(0);});
 it("separa denominadores, notas ausentes e cargas zero reais",()=>{const r=resumoBemEstar([linha,{...linha,atleta_id:2,pre:null,pos:{pse:0,duracao_min:null,carga:null}}],[1,2,3],true);expect(r).toMatchObject({pre:1,semResposta:2,nota:.8,aptos:1,pse:2.5,duracao:60,cargaMedia:300,cargaTotal:300,dadosPse:2,dadosCarga:1});expect(resumoBemEstar([],[],true)).toMatchObject({nota:null,cargaTotal:null,pse:null,semResposta:0});});
 it("protege respostas individuais e dados brutos por perfil, fornece os cinco domínios só no acesso autorizado",()=>{const r=resumoBemEstar([linha],[1],false);expect(r.dominio).toBeNull();expect(r.legado).toBeNull();expect(r.dor).toBeNull();expect(r.urina).toBeNull();expect(resumoBemEstar([linha],[1],true).dominio).toHaveLength(5);});
 it("vínculo institucional e consulta DM sem abrir prontuário ou compras ao perfil Saúde",()=>{expect(FUNCOES.comissao).toBe("Comissão técnica");expect(permite("comissao","sau.saude","tratamentos")).toBe(true);expect(permite("fisiologia","sau.saude","tratamentos")).toBe(true);expect(podeArea("comissao","dm")).toBe(false);expect(podeArea("fisiologia","dm")).toBe(false);expect(modulosDo("saude").some(m=>m.id==="compras")).toBe(false);expect(permite("saude","cmp.requisicoes","solicitar")).toBe(false);expect(permite("saude","sau.saude","materiais")).toBe(true);});
});
