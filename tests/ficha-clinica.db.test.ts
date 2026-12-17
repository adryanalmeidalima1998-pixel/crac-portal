/**
 * Ligação com o clínico no banco real (TEST_DATABASE_URL): restrição com período, dor em teste pendente até a
 * liberação, pendência sem detalhe clínico para a preparação física e dor do questionário (portal e planilha CRAC).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

describe.skipIf(!URL)("ficha da fisio e dor em teste", () => {
  let db: typeof import("@/server/db");
  let fc: typeof import("@/server/saude/ficha-clinica");
  let u: { id: string; email: string; nome: string; perfil: "saude"; trocar_senha: boolean };
  let atleta: number;
  const suf = randomUUID().slice(0, 6);
  const nome = `Atleta Ficha ${suf}`;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    fc = await import("@/server/saude/ficha-clinica");
    const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,'Fisio','x','saude',false) RETURNING id", [`fisio-${suf}@t.local`]);
    u = { id: r!.id, email: `fisio-${suf}@t.local`, nome: "Fisio", perfil: "saude", trocar_senha: false };
    atleta = (await db.one<{ id: number }>("INSERT INTO squad (nome, posicao) VALUES ($1, 'Zagueiro') RETURNING id", [nome]))!.id;
    await db.query("INSERT INTO fis_bem_estar (atleta_id, data, momento, dor, dor_local) VALUES ($1, CURRENT_DATE - 2, 'pre', 6, 'Posterior da coxa direita')", [atleta]);
    await db.query(`INSERT INTO fis_bem_estar_crac (atleta_id, data, momento, respondido_em, prontidao) VALUES ($1, CURRENT_DATE - 1, 'pre', now(), $2::jsonb)`,
      [atleta, JSON.stringify({ temDor: true, locais: ["9 - Panturrilha direita"], urina: 3 })]);
  });

  afterAll(async () => { await db.query("DELETE FROM squad WHERE id = $1", [atleta]); await db.encerrarPool(); });

  it("grava restrição e ocorrência ligadas ao cadastro e só libera uma vez", async () => {
    const r = await fc.criarRegistro(u, "restricao", { atleta: nome, restricao: "Sem sprint / alta velocidade", inicio: "2026-12-10", fim: "2026-12-30" });
    expect(r.atleta_id).toBe(atleta);
    const o = await fc.criarRegistro(u, "ocorrencia", { atleta: nome, atleta_id: atleta, teste: "Sprint", data: "2026-12-16", regiao: "Posterior da coxa direita", intensidade: "7", interrompeu: true });
    expect(o.intensidade).toBe(7);
    const pend = await fc.pendenciasLiberacao();
    const minha = pend.find((p) => p.atleta === nome)!;
    expect(minha).toEqual({ atleta: nome, teste: "Sprint", data: "2026-12-16" });
    await fc.executarAcao(u, "ocorrencia", o.id, "liberar");
    await expect(fc.executarAcao(u, "ocorrencia", o.id, "liberar")).rejects.toThrow(/já liberada/);
    expect((await fc.pendenciasLiberacao()).some((p) => p.atleta === nome)).toBe(false);
    await fc.executarAcao(u, "restricao", r.id, "encerrar");
    const ficha = await fc.listarFicha();
    expect(ficha.restricoes.find((x) => x.id === r.id)?.encerrada_em).toBeTruthy();
  });

  it("lê a dor do questionário do portal e da planilha CRAC", async () => {
    const q = (await fc.dorDoQuestionario(60)).filter((l) => l.atleta === nome);
    expect(q.map((l) => l.texto).sort()).toEqual(["9 - Panturrilha direita", "Posterior da coxa direita"]);
    expect(q.find((l) => l.texto.startsWith("Posterior"))!.intensidade).toBe(6);
  });
});
