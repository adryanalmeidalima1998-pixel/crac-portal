import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;
type U = { id: string; email: string; nome: string; perfil: "executivo" | "presidencia" | "comissao"; trocar_senha: boolean };

describe.skipIf(!URL)("montagem do elenco no banco", () => {
  let db: typeof import("@/server/db");
  let mt: typeof import("@/server/futebol/montagem");
  const u: Record<string, U> = {};
  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    mt = await import("@/server/futebol/montagem");
    const suf = randomUUID().slice(0, 6);
    for (const p of ["executivo", "presidencia", "comissao"] as const) {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id", [`${p}-mt-${suf}@t.local`, `${p} mt`, p]);
      u[p] = { id: r!.id, email: "", nome: p, perfil: p, trocar_senha: false };
    }
  });
  afterAll(async () => { await db?.encerrarPool(); });

  it("cópia de cenário, edição com trava de versão, permissões e auditoria", async () => {
    const orig = (await mt.listarMontagens(u.presidencia)).find((m) => m.nome === "Estimativa inicial do elenco")!;
    expect(orig.resumo.total).toBe(226000);
    await expect(mt.criarMontagem(u.presidencia, { nome: "X", chave_envio: randomUUID() })).rejects.toThrow(/executivo/);
    await expect(mt.listarMontagens(u.comissao)).rejects.toThrow(/não acessa/);
    const chave = randomUUID();
    const id = await mt.criarMontagem(u.executivo, { nome: "Cenário enxuto", copiar_de: orig.id, chave_envio: chave });
    expect(await mt.criarMontagem(u.executivo, { nome: "Cenário enxuto", copiar_de: orig.id, chave_envio: chave })).toBe(id); // reenvio não duplica
    const m = (await mt.obterMontagem(u.executivo, id))!;
    const vagas = m.vagas.map((v) => (v.posicao === "CA" && v.papel === "reserva" ? { ...v, salario: 12000 } : v));
    const r = await mt.salvarMontagem(u.executivo, id, m.versao, { nome: m.nome, temporada: m.temporada, meses: 6, observacao: "Reserva do 9 mais barato", vagas });
    expect(r).toEqual({ versao: m.versao + 1, total: 223000 });
    await expect(mt.salvarMontagem(u.executivo, id, m.versao, { nome: m.nome, temporada: m.temporada, meses: 6, vagas })).rejects.toThrow(/Outra pessoa salvou/);
    await expect(mt.salvarMontagem(u.presidencia, id, r.versao, { nome: m.nome, temporada: m.temporada, meses: 6, vagas })).rejects.toThrow(/Só o executivo/);
    await expect(mt.salvarMontagem(u.executivo, id, r.versao, { nome: m.nome, temporada: m.temporada, meses: 6, vagas: vagas.filter((v) => v.posicao !== "GOL") })).rejects.toThrow(/Goleiro: falta/);
    expect((await mt.obterMontagem(u.presidencia, id))!.meses).toBe(6);
    expect((await mt.obterMontagem(u.presidencia, orig.id))!.vagas.find((v) => v.posicao === "CA" && v.papel === "reserva")!.salario).toBe(15000); // original intacto
    const aud = await db.query<{ acao: string; detalhes: { total_antes?: number; total_depois?: number } }>("SELECT acao, detalhes FROM auditoria WHERE usuario_id = $1 ORDER BY id", [u.executivo.id]);
    expect(aud.map((a) => a.acao)).toEqual(["futebol.montagem_criar", "futebol.montagem_salvar"]);
    expect(aud[1].detalhes).toMatchObject({ total_antes: 226000, total_depois: 223000 });
    await mt.arquivarMontagem(u.executivo, id, true);
    await db.query("DELETE FROM fut_montagens WHERE id = $1", [id]);
  });
});
