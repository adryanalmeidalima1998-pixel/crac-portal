import { beforeAll, afterAll, it, expect, describe } from "vitest";
import { randomUUID } from "node:crypto";
import { query, encerrarPool } from "@/server/db";
import {
  alterarEscala,
  escalaInterna,
  escalaLiberada,
  operacao,
  salvarTarefa,
  salvarViagem,
  viagemDoJogo,
} from "@/server/futebol/operacao";
import type { Usuario } from "@/server/auth";
const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const f = (o: Record<string, string>) => {
  const d = new FormData();
  for (const [k, v] of Object.entries(o)) d.set(k, v);
  return d;
};
describe.skipIf(!url)("operação da partida", () => {
  let u: Usuario, cozinha: Usuario, jogo: string, equipe: string;
  const jogadores: number[] = [];
  beforeAll(async () => {
    if (!["127.0.0.1", "localhost"].includes(new URL(url!).hostname))
      throw Error("Use banco descartável local.");
    const criar = async (perfil: string) =>
      (
        await query(
          "INSERT INTO usuarios(email,nome,perfil,senha_hash) VALUES($1,$2,$2,'teste') RETURNING *",
          [randomUUID() + "@teste.local", perfil],
        )
      )[0] as Usuario;
    u = await criar("admin");
    cozinha = await criar("cozinha");
    const eq = (
      await query("SELECT id,entidade_id FROM fut_equipes LIMIT 1")
    )[0];
    equipe = eq.id;
    await query("INSERT INTO usuario_entidades VALUES($1,$2)", [
      cozinha.id,
      eq.entidade_id,
    ]);
    jogo = (
      await query(
        "INSERT INTO fut_jogos(equipe_id,data,adversario,chave_envio) VALUES($1,current_date,'Visitante',$2) RETURNING id",
        [equipe, randomUUID()],
      )
    )[0].id;
    for (let i = 1; i <= 11; i++) {
      const a = (
        await query(
          "INSERT INTO squad(nome,numero) VALUES($1,$2) RETURNING id",
          ["Atleta " + i, i],
        )
      )[0].id;
      await query(
        "INSERT INTO fut_vinculos(atleta_id,equipe_id,temporada,inicio,motivo) VALUES($1,$2,2027,current_date,'cadastro')",
        [a, equipe],
      );
      jogadores.push(a);
    }
  });
  afterAll(encerrarPool);
  it("isola tarefas por setor e protege atualização concorrente", async () => {
    const op = await operacao(cozinha, jogo);
    expect(op?.tarefas.every((t) => t.setor === "alimentacao")).toBe(true);
    expect(await escalaInterna(cozinha, jogo)).toBeNull();
    const form = f({
      chave: "alimentacao-1",
      situacao: "Concluída",
      observacao: "Confirmado",
      responsavel: "Cozinha",
      versao: "0",
    });
    await salvarTarefa(cozinha, jogo, form);
    await expect(salvarTarefa(cozinha, jogo, form)).rejects.toThrow(
      "atualizou",
    );
    form.set("chave", "financeiro-1");
    await expect(salvarTarefa(cozinha, jogo, form)).rejects.toThrow("acesso");
  });
  it("registra delegação e logística, mantém equipe e prazos", async () => {
    const form = f({
      versao: "0",
      motorista: "João",
      saida: "2026-12-11T08:00",
      retorno: "2026-12-11T21:00",
      passageiros: String(jogadores[0]),
    });
    await salvarViagem(u, jogo, form);
    expect((await viagemDoJogo(u, jogo))?.viagem?.passageiros).toEqual([
      jogadores[0],
    ]);
    expect(await viagemDoJogo(cozinha, jogo)).toBeNull();
    await query("UPDATE fut_jogos SET mando='fora' WHERE id=$1", [jogo]);
    expect(
      (await operacao(u, jogo))?.tarefas.some((t) => t.setor === "arena"),
    ).toBe(false);
  });
  it("bloqueia publicação antecipada e invalida o link após correção", async () => {
    const form = f({
      versao: "0",
      liberar: "2099-01-01T12:00",
      capitao: String(jogadores[0]),
    });
    for (const a of jogadores) form.set("atleta_" + a, "Titular");
    await alterarEscala(u, jogo, form, false);
    const pub = f({ versao: "1", contatos: "Imprensa" });
    await expect(alterarEscala(u, jogo, pub, true)).rejects.toThrow("horário");
    form.set("versao", "1");
    form.set("liberar", "2020-01-01T12:00");
    await alterarEscala(u, jogo, form, false);
    pub.set("versao", "2");
    await expect(alterarEscala(cozinha, jogo, pub, true)).rejects.toThrow(
      "acesso",
    );
    await alterarEscala(u, jogo, pub, true);
    const token = (await escalaInterna(u, jogo))!.destinos[0].token;
    expect((await escalaLiberada(token))?.elenco).toHaveLength(11);
    form.set("versao", "2");
    await alterarEscala(u, jogo, form, false);
    expect(await escalaLiberada(token)).toBeNull();
  });
});
