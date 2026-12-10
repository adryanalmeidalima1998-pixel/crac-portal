/**
 * Etapa 17 com banco real: Configurações por responsável autorizado (temporadas, numeração, auditoria), notificação
 * de estoque mínimo e acesso ao pedido pelo endereço direto só para quem o enxerga nas listas.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { modulosDo } from "@/lib/modulos";
import { permite } from "@/lib/permissoes";

const URL = process.env.TEST_DATABASE_URL;
if (URL) process.env.DATABASE_URL = URL;

type P = "admin" | "presidencia" | "executivo" | "financeiro" | "compras" | "nutricao" | "almoxarifado" | "comissao";
type U = { id: string; email: string; nome: string; perfil: P; trocar_senha: boolean };

describe("Configurações e acesso (puro)", () => {
  it("cada operação de Configurações tem dono: administrador ou responsável autorizado", () => {
    const quem = (a: Parameters<typeof permite>[2]) => (["admin", "presidencia", "executivo", "financeiro", "compras"] as const).filter((p) => permite(p, "cfg.config", a));
    expect(quem("usuarios")).toEqual(["admin"]);
    expect(quem("numeracao")).toEqual(["admin"]);
    expect(quem("entidades")).toEqual(["admin"]);
    expect(quem("alcadas")).toEqual(["admin", "presidencia"]);
    expect(quem("auditoria")).toEqual(["admin", "presidencia"]);
    expect(quem("temporadas")).toEqual(["admin", "presidencia", "executivo"]);
  });
  it("o menu de Configurações mostra só as telas liberadas para o perfil", () => {
    const telas = (p: P) => modulosDo(p).find((m) => m.id === "configuracoes")?.grupos.flatMap((g) => g.telas.map((t) => t.href)) ?? [];
    expect(telas("admin")).toHaveLength(10);
    expect(telas("presidencia")).toEqual(expect.arrayContaining(["/configuracoes", "/configuracoes/alcadas", "/configuracoes/auditoria", "/configuracoes/temporadas"]));
    expect(telas("presidencia")).not.toContain("/usuarios");
    expect(telas("executivo")).toEqual(["/configuracoes/temporadas"]);
    expect(telas("financeiro")).toEqual([]);
    expect(modulosDo("executivo").find((m) => m.id === "configuracoes")?.inicio).toBe("/configuracoes/temporadas");
  });
});

describe.skipIf(!URL)("Configurações no banco", () => {
  let db: typeof import("@/server/db");
  let cfg: typeof import("@/server/configuracao");
  let pend: typeof import("@/server/pendencias");
  let pd: typeof import("@/server/compras/pedidos");
  const u: Record<string, U> = {};
  let suf: string;

  beforeAll(async () => {
    if (/neon\.tech|vercel/.test(URL!)) throw new Error("TEST_DATABASE_URL parece produção.");
    db = await import("@/server/db");
    cfg = await import("@/server/configuracao");
    pend = await import("@/server/pendencias");
    pd = await import("@/server/compras/pedidos");
    suf = randomUUID().slice(0, 6).toLowerCase();
    const ent = (await db.one<{ id: string }>("SELECT id FROM entidades WHERE nome_curto = 'CRAC'"))!.id;
    for (const p of ["admin", "presidencia", "executivo", "financeiro", "compras", "nutricao", "almoxarifado"] as P[]) {
      const r = await db.one<{ id: string }>("INSERT INTO usuarios (email, nome, senha_hash, perfil, trocar_senha) VALUES ($1,$2,'x',$3,false) RETURNING id", [`${p}-${suf}@t.local`, `${p} ${suf}`, p]);
      await db.query("INSERT INTO usuario_entidades VALUES ($1, $2)", [r!.id, ent]);
      u[p] = { id: r!.id, email: "", nome: p, perfil: p, trocar_senha: false };
    }
  });
  afterAll(async () => { await db?.encerrarPool(); });

  it("temporadas: presidência troca a atual, só uma é atual, período não se sobrepõe; financeiro não mexe", async () => {
    const atualAntes = (await cfg.listarTemporadas()).find((t) => t.atual)!.ano;
    await expect(cfg.salvarTemporada(u.financeiro, { ano: 2030, nome: "Temporada 2030", inicio: "2029-11-01", fim: "2030-10-31", atual: false })).rejects.toThrow(/perfil/);
    await cfg.salvarTemporada(u.presidencia, { ano: 2030, nome: "Temporada 2030", inicio: "2029-11-01", fim: "2030-10-31", atual: true });
    let ts = await cfg.listarTemporadas();
    expect(ts.filter((t) => t.atual).map((t) => t.ano)).toEqual([2030]);
    await expect(cfg.salvarTemporada(u.presidencia, { ano: 2031, nome: "Temporada 2031", inicio: "2030-06-01", fim: "2031-05-31", atual: false })).rejects.toThrow(/sobrepõe à temporada 2030/);
    await cfg.salvarTemporada(u.executivo, { ...ts.find((t) => t.ano === atualAntes)!, atual: true });
    ts = await cfg.listarTemporadas();
    expect(ts.filter((t) => t.atual).map((t) => t.ano)).toEqual([atualAntes]);
    await db.query("DELETE FROM cfg_temporadas WHERE ano = 2030");
    const aud = await db.query<{ acao: string; alvo: string }>("SELECT acao, alvo FROM auditoria WHERE usuario_id = ANY($1::uuid[]) AND acao = 'config.temporada' ORDER BY id", [[u.presidencia.id, u.executivo.id]]);
    expect(aud.map((a) => a.alvo)).toEqual(["2030", String(atualAntes)]);
  });

  it("numeração só avança, com motivo, e só o administrador mexe", async () => {
    await db.query("INSERT INTO documento_sequencias (prefixo, ano, ultimo) VALUES ('ZZ', 2026, 5) ON CONFLICT (prefixo, ano) DO UPDATE SET ultimo = 5");
    await expect(cfg.avancarNumeracao(u.presidencia, "ZZ", 2026, 10, "continuar a sequência")).rejects.toThrow(/perfil/);
    await expect(cfg.avancarNumeracao(u.admin, "ZZ", 2026, 4, "voltar a numeração")).rejects.toThrow(/só avança/);
    await expect(cfg.avancarNumeracao(u.admin, "ZZ", 2026, 50, "")).rejects.toThrow(/Explique/);
    await cfg.avancarNumeracao(u.admin, "ZZ", 2026, 50, "Continuar a numeração do talão de papel");
    expect((await cfg.numeracao(u.admin)).find((n) => n.prefixo === "ZZ")!.proximo).toBe("ZZ-2026-0051");
    await db.query("DELETE FROM documento_sequencias WHERE prefixo = 'ZZ'");
  });

  it("auditoria: filtro por usuário, módulo e texto; quem não é autorizado não consulta", async () => {
    const r = await cfg.consultarAuditoria(u.presidencia, { usuario: u.admin.id, modulo: "Acesso", q: "ZZ-2026" });
    expect(r.linhas.map((l) => [l.acao, l.alvo])).toEqual([["config.numeracao", "ZZ-2026"]]);
    expect(r.linhas[0].detalhes).toMatchObject({ de: 5, para: 50, origem: "portal" });
    expect((await cfg.consultarAuditoria(u.admin, { modulo: "Estoque", usuario: u.admin.id })).total).toBe(0);
    await expect(cfg.consultarAuditoria(u.financeiro, {})).rejects.toThrow(/perfil/);
  });

  it("notificação de estoque mínimo para o almoxarifado e para Compras, não para quem não vê estoque", async () => {
    const it = (await db.one<{ id: string }>("INSERT INTO est_itens (codigo, descricao, unidade, estoque_minimo) VALUES ($1, 'Fita de tape (teste)', 'un', 10) RETURNING id", [`TAPE-${suf.toUpperCase()}`]))!.id;
    const local = (await db.one<{ id: string }>("SELECT id FROM est_locais WHERE nome = 'Almoxarifado'"))!.id;
    await db.query(`INSERT INTO est_movimentos (numero, item_id, local_id, tipo, quantidade, data_movimento, origem_tipo, chave_envio) VALUES ($1,$2,$3,'entrada',4,'2026-12-01','saldo_inicial',$4)`,
      [`MOV-T-${suf}`, it, local, randomUUID()]);
    const minimo = async (x: U) => (await pend.minhasPendencias(x)).find((p) => p.id === "est-minimo");
    expect(await minimo(u.almoxarifado)).toMatchObject({ nivel: "alerta", href: "/estoque/itens?abaixo=1" });
    expect((await minimo(u.compras))?.qtd).toBeGreaterThanOrEqual(1);
    expect(await minimo(u.financeiro)).toBeUndefined();
    expect(await minimo(u.nutricao)).toBeUndefined();
  });

  it("pedido pelo endereço direto: abre para Compras, Financeiro e o almoxarifado; não para a nutrição que não o pediu", async () => {
    const pid = (await db.one<{ id: string }>("SELECT id FROM cmp_pedidos WHERE status = 'enviado' ORDER BY criado_em LIMIT 1"))?.id;
    if (!pid) return;
    expect(await pd.obterPedido(u.compras, pid)).not.toBeNull();
    expect(await pd.obterPedido(u.financeiro, pid)).not.toBeNull();
    expect(await pd.obterPedido(u.almoxarifado, pid)).not.toBeNull();
    expect(await pd.obterPedido(u.nutricao, pid)).toBeNull();
  });
});
