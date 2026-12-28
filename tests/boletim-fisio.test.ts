import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cruzarBoletim, lerBoletim } from "@/lib/saude/boletim";
import { boletim, lerOrigem, confirmarNomes } from "@/server/saude/boletim";
import type { Usuario } from "@/server/auth";

const cab = "Atualizado em,Atleta,Posição,Situação,Lesão,Lado,Data da lesão,Dias de afastamento,Fase da reabilitação,Previsão de retorno,Restrição,Revisar em";
const linha = '"28/12/2026, 14:28",Atleta Á,Meia,Lesionado ou em reabilitação,"sigiloso, teste",Esquerdo,18/7/2019,2720,Fase X,A definir,,';
const ok = '"28/12/2026, 14:28",Atleta B,Goleiro,Disponível,,,,,,,,';
const url = "https://docs.google.com/spreadsheets/d/teste/export?format=csv&gid=0";
const csv = (texto: string) => new Response(texto, {headers:{"content-type":"text/csv; charset=utf-8"}});
const elenco = [{id: 10, nome:"ATLETA A", posicao:"Meia"}, {id:11,nome:"Atleta B",posicao:null}];
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("boletim do profissional", () => {
  it("preserva campos entre aspas e não revela informações clínicas na visão esportiva", () => {
    const itens = lerBoletim("\uFEFF" + [cab,linha,ok].join("\r\n"));
    const seguro = cruzarBoletim(itens, elenco, false);
    expect(seguro.atletas.map(a=>a.estado)).toEqual(["acompanhamento","disponivel"]);
    expect(JSON.stringify(seguro)).not.toMatch(/sigiloso|Esquerdo|Fase X|2720|2019/);
    expect(cruzarBoletim(itens, elenco, true).atletas[0]).toMatchObject({
      atualizado:"2026-12-28T14:28:00", retorno:null, clinica:{revisarData:true, lesao:"sigiloso, teste", dias:"2720"}
    });
  });
  it("não libera automaticamente em caso de dúvida, duplicidade ou homônimo", () => {
    const b = lerBoletim([cab,linha,linha,ok.replace("Disponível","Outro")].join("\n"));
    expect(cruzarBoletim(b,elenco,false)).toMatchObject({atletas:[{id:11,estado:"conferir"}],pendencias:1,nomesPendentes:[]});
    expect(cruzarBoletim(b,[...elenco,{...elenco[1],id:12}],true).atletas[0].id).toBeNull();
    expect(cruzarBoletim(b,[],false).nomesPendentes).toEqual([]);
  });
  it("conta nomes da fonte sem inventar vínculos e reconhece o nome civil e aliases exatos", () => {
    const b = lerBoletim([cab,linha,ok].join("\n"));
    const a = [{id:5,nome:"Cinco",posicao:null,civil:"Atleta A"},{id:6,nome:"Seis",posicao:null,aliases:["ATLETA B"]}];
    expect(cruzarBoletim(b,a,false).atletas.map(x=>x.id)).toEqual([5,6]);
    const sem = cruzarBoletim(b,[],false,true);
    expect(sem.atletas).toHaveLength(2);
    expect(sem.pendencias).toBe(2);
    expect(sem.atletas[0]).toMatchObject({id:null,clinica:null,estado:"acompanhamento"});
    expect(cruzarBoletim(b,a,false,false,new Map([["ATLETA B",5]])).atletas).toHaveLength(0);
  });
  it("recusa cabeçalho incompleto, data impossível e conteúdo não CSV", () => {
    for (const s of [cab, "login", cab.replace("Lado","Outra")+"\n"+ok, cab+"\n"+ok.replace("28/12","31/02")])
      expect(()=>lerBoletim(s)).toThrow();
  });
  it("limita a origem e rejeita login, destino externo e arquivo grande", async () => {
    const f = vi.fn().mockResolvedValueOnce(Response.redirect("https://example.org/"))
      .mockResolvedValueOnce(new Response("login")).mockResolvedValueOnce(csv("a".repeat(525000)));
    vi.stubGlobal("fetch",f);
    await expect(lerOrigem(url.replace("docs.google.com","example.org"))).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
    for (let i=0;i<3;i++) await expect(lerOrigem(url)).rejects.toThrow();
    expect(f).toHaveBeenCalledTimes(3);
  });
});

const dbURL = process.env.TEST_DATABASE_URL;
it.skipIf(!dbURL)("limita por equipe e perfil, atualiza a leitura e indica falha sem zerar o boletim", async () => {
  if (!dbURL || /neon\.tech|vercel/.test(dbURL)) throw new Error("Use banco de teste");
  vi.stubEnv("DATABASE_URL",dbURL);
  vi.stubEnv("CRAC_FISIOTERAPIA_CSV", url);
  const {one,query,encerrarPool} = await import("@/server/db");
  const nome = "Atleta " + randomUUID().slice(0,8);
  const f = vi.fn().mockResolvedValueOnce(csv(cab+"\n"+linha.replace("Atleta Á",nome)))
    .mockResolvedValueOnce(csv(cab+"\n"+ok.replace("Atleta B",nome))).mockRejectedValue(new Error("indisponível"));
  vi.stubGlobal("fetch",f);
  try {
    const q = (await one<{id:string;entidade_id:string}>("SELECT id,entidade_id FROM fut_equipes WHERE codigo='PRO'"))!;
    const a = (await one<{id:number}>("INSERT INTO squad (nome,posicao,data_nascimento) VALUES ($1,'Meia','2000-01-01') RETURNING id",[nome]))!;
    await query("INSERT INTO fut_vinculos(atleta_id,equipe_id,temporada,inicio,motivo) VALUES ($1,$2,2027,current_date,'cadastro')",[a.id,q.id]);
    async function usuario(perfil: Usuario["perfil"]) {
      const u=(await one<Usuario>("INSERT INTO usuarios(email,nome,senha_hash,perfil,trocar_senha) VALUES($1,'Teste','x',$2,false) RETURNING id,email,nome,perfil,trocar_senha",[randomUUID()+"@test.invalid",perfil]))!;
      await query("INSERT INTO usuario_entidades VALUES($1,$2)",[u.id,q.entidade_id]);
      return u;
    }
    const com = await usuario("comissao"), med = await usuario("saude"), fis = await usuario("fisioterapia"), pres = await usuario("presidencia");
    for (const u of [com, fis, await usuario("financeiro"), {...med,trocar_senha:true}]) expect(await boletim(u)).toBeNull();
    expect(await boletim(pres,randomUUID())).toBeNull();
    expect(f).not.toHaveBeenCalled();
    await query("INSERT INTO fut_comissao(usuario_id,equipe_id,funcao) VALUES ($1,$2,'treinador')",[com.id,q.id]);
    await query("INSERT INTO dm_equipes_autorizadas VALUES ($1,$2)",[fis.id,q.id]);
    const agora = Date.now();
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(agora);
    expect(await boletim(med)).toMatchObject({atletas:[{id:a.id,clinica:{lesao:"sigiloso, teste"}}]});
    for (const u of [com, fis, pres]) expect(await boletim(u)).toMatchObject({acompanhados:1,atletas:[{id:a.id,clinica:null}]});
    await query("UPDATE squad SET nome=$1 WHERE id=$2",["Esportivo "+nome,a.id]);
    const pendente = await boletim(med);
    if (!pendente || pendente.erro) throw Error("Boletim ausente");
    expect(pendente.atletas[0].id).toBeNull();
    const chave = "vinculo-"+pendente.edicao[0].hash+"-0";
    const form = new FormData();
    form.set(chave,String(a.id)); form.set("conferi","sim");
    expect(await confirmarNomes(pres,form)).toBe(false);
    expect(await confirmarNomes(med,form)).toBe(true);
    expect(await confirmarNomes(med,form)).toBe(false);
    expect(await boletim(pres)).toMatchObject({atletas:[{id:a.id,clinica:null}],edicao:[]});
    expect(f).toHaveBeenCalledTimes(1);
    vi.setSystemTime(agora+65000);
    expect(await boletim(pres)).toMatchObject({disponiveis:1,acompanhados:0});
    vi.setSystemTime(agora+130000);
    expect(await boletim(pres)).toMatchObject({disponiveis:1,falha:true});
    vi.setSystemTime(agora+1200000);
    expect(await boletim(pres)).toEqual({erro:true});
  } finally { await encerrarPool(); }
});

describe("identidade do boletim", () => {
  const time = [{id:7,nome:"Davi Jr.",posicao:"Médio"}, {id:8,nome:"Danilo",posicao:"Goleiro"}];
  const nome = "Davi de Souza Júnior";
  const reg = (n:string, id="") => lerBoletim(cab+",ID do atleta\n"+ok.replace("Atleta B",n).replace("Goleiro","Volante")+","+id)[0];
  it("sugere para revisão sem anexar e não mostra a sugestão na visão esportiva",()=>{
    const r = [reg(nome)];
    expect(cruzarBoletim(r,time,true)).toMatchObject({indicacoes:[{nome,id:7}],atletas:[{id:null}]});
    expect(cruzarBoletim(r,time,false)).toMatchObject({indicacoes:[],atletas:[]});
    expect(cruzarBoletim([reg(nome),reg("Davi da Silva Junior")],time,true).indicacoes).toEqual([]);
    expect(cruzarBoletim(r,[...time,{...time[0],id:9}],true).indicacoes).toEqual([]);
    expect(cruzarBoletim([reg("Danilo Souza")],[{...time[1],posicao:"Médio"}],true).indicacoes).toEqual([]);
  });
  it("requer ID válido, sem colisão e com segunda evidência",()=>{
    const r = reg(nome,"7");
    expect(cruzarBoletim([r],time,false).atletas[0].id).toBe(7);
    for(const id of ["8","7.0","0","99999"]) expect(cruzarBoletim([reg(nome,id)],time,false).atletas).toEqual([]);
    expect(cruzarBoletim([r,reg("Outro","7")],time,false).atletas).toEqual([]);
    expect(cruzarBoletim([reg("Outro","7")],time,false).atletas).toEqual([]);
    expect(cruzarBoletim([r],time,false,false,new Map([["DAVI DE SOUZA JUNIOR",8]])).atletas).toEqual([]);
    expect(cruzarBoletim([reg("Danilo","7")],time,false).atletas).toEqual([]);
  });
});
