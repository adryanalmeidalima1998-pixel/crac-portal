import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CardsBemEstar } from "@/components/cards-bem-estar";
import type { LinhaDia } from "@/server/fisiologia/bemestar";
import { abaBemEstar, agruparRegioes, estadoPre, filtrarPre, filtroPre, metricasPre, ocorrenciasDor, ordenarPre } from "@/lib/fisiologia/cards-bem-estar";
import { permite } from "@/lib/permissoes";

const base: LinhaDia = {
  atleta_id: 1, nome: "Atleta teste", equipe: "Profissional",
  pre: { nota: .6, faixa: "atencao", sono: null, horas_sono: null, recuperacao: null, urina: null, dor: null, dor_local: null, gastro: null, peso: null,
    crac: { fadiga: 2, sono: 3, dorMuscular: 3, estresse: 3, humor: 4, urina: 3, temDor: true, locais: ["Região teste", "Região secundária"] } },
  pos: { pse: 0, duracao_min: 60, carga: 0, dor: null, dor_local: null, peso: null },
};
const sem: LinhaDia = { atleta_id: 2, nome: "Atleta sem resposta", equipe: "Profissional", pre: null, pos: null };
const critico: LinhaDia = { ...base, atleta_id: 3, nome: "Atleta crítico", pre: { ...base.pre!, nota: .3, faixa: "critico", crac: null, dor: 4, dor_local: "Região teste", sono: 3, horas_sono: 6, recuperacao: 4 }, pos: null };
const apto: LinhaDia = { ...base, atleta_id: 4, nome: "Atleta apto", pre: { ...base.pre!, nota: .8, faixa: "apto", crac: { ...base.pre!.crac!, temDor: false, locais: [] } }, pos: null };
const render = (detalhe:boolean,aba:"pre"|"pos"|"dor") => renderToStaticMarkup(createElement(CardsBemEstar,{
  linhas:[base,sem,critico], visiveis:[base,sem,critico], contexto:[{atleta_id:1,posicao:"Lateral",tem_foto:true,gps_sessoes:1}],
  ocorrencias:ocorrenciasDor([base,critico],detalhe), detalhe, aba, filtro:"todos", somenteDorAlta:false, hoje:true,
  href:"/fisiologia/bem-estar?data=2027-01-01",
}));

describe("Cards compartilhados de bem-estar",()=>{
  it("mantém links antigos, protege a aba dor e não usa o elenco ativo para pendências históricas",()=>{
    expect(abaBemEstar(undefined,"pos",true)).toBe("pos");
    expect(abaBemEstar("dor",undefined,false)).toBe("pre");
    expect(abaBemEstar("dor",undefined,true)).toBe("dor");
    expect(filtroPre("sem-pre",false)).toBe("todos");
    expect(filtrarPre([base,sem], "sem-pre",new Set([2]))).toEqual([sem]);
    expect(filtrarPre([base,sem], "sem-pre",new Set())).toEqual([]);
    expect(estadoPre(sem)).toEqual({tom:"neutro",label:"Sem resposta"});
    expect(ordenarPre([sem,apto,base,critico]).map(l=>l.atleta_id)).toEqual([3,1,4,2]);
  });
  it("respeita as escalas do formulário CRAC e dos registros legados",()=>{
    expect(metricasPre(base.pre!)).toHaveLength(5);
    expect(metricasPre(base.pre!).every(m=>m.max===5&&m.unidade==="/5")).toBe(true);
    expect(metricasPre(critico.pre!)).toMatchObject([{label:"Sono",valor:3,max:10},{label:"Horas de sono",valor:6,unidade:" h"},{label:"Recuperação",valor:4,max:10}]);
  });
  it("separa regiões, relatos sem intensidade e filtro numérico, sem inventar valores",()=>{
    const dor=ocorrenciasDor([base,critico,apto],true);
    expect(dor).toHaveLength(2);
    expect(dor.map(o=>[o.atleta_id,o.intensidade])).toEqual([[3,4],[1,null]]);
    expect(agruparRegioes(dor)[0]).toEqual({local:"Região teste",total:2});
    expect(ocorrenciasDor([base,critico],false)).toEqual([]);
    expect(ocorrenciasDor([{...critico,pre:{...critico.pre!,dor:0,dor_local:"0 - Sem dor"}}],true)).toEqual([]);
  });
  it("exibe as respostas completas nos seis perfis e não libera edição para quem só consulta",()=>{
    for(const p of ["admin","presidencia","executivo","comissao","saude","fisiologia"] as const){
      expect(permite(p,"sau.saude","fisiologia")).toBe(true);
      const detalhe=permite(p,"sau.saude","bem_estar_ver");
      expect(detalhe).toBe(true);
      expect(permite(p,"sau.saude","bem_estar")).toBe(["admin","saude","fisiologia"].includes(p));
      const html=render(detalhe,"pre");
      expect(html).toContain("Atleta teste");
      expect(html).toContain("Atenção");
      expect(html).toContain("/api/fisiologia/atletas/1/foto");
      expect(html).toContain("Sem resposta");
      expect(html).toContain("GPS do dia anterior");
      expect(html).toContain("Qualidade do Sono");
      expect(html).toContain("Dor Muscular Geral");
      expect(html).toContain("Mais cansado(a) que o normal");
      expect(html).toContain("3/8");
      expect(html).not.toContain("reservados");
      expect(html.includes("Região teste")).toBe(detalhe);
      expect(html.includes("Dor localizada")).toBe(detalhe);
    }
    expect(permite("financeiro","sau.saude","fisiologia")).toBe(false);
    expect(permite("financeiro","sau.saude","bem_estar_ver")).toBe(false);
  });
  it("mostra PSE e carga zero quando registrados; não confunde com ausência",()=>{
    const html=render(false,"pos");
    expect(html).toContain("0/10");
    expect(html).toContain("0 UA");
    expect(html).toContain("60 min");
    expect(html).toContain("Absolutamente nada");
    expect(html).not.toContain("Região teste");
    const dor=render(true,"dor");
    expect(dor).toContain("Regiões relatadas");
    expect(dor).toContain("Intensidade não informada");
    expect(dor).toContain("4/10");
  });
});
