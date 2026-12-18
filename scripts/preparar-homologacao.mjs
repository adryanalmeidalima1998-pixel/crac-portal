// Somente duas bases locais, novas, migradas e descartáveis. Nunca apaga bases.
import pg from "pg";
const urls = [process.env.TEST_DATABASE_URL, process.env.E2E_DATABASE_URL];
if (
  process.env.CONFIRMAR_BASES_SINTETICAS !== "sim" ||
  !urls.every((url, i) => {
    if (!url) return false;
    const u = new URL(url);
    return (
      u.protocol === "postgresql:" &&
      ["127.0.0.1", "localhost"].includes(u.hostname) &&
      !u.search &&
      u.pathname === ["/crac_qa", "/crac_e2e"][i]
    );
  })
)
  throw new Error(
    "Aponte TEST_DATABASE_URL e E2E_DATABASE_URL para crac_qa e crac_e2e locais. Confirme o uso descartável.",
  );
for (const [i, url] of urls.entries()) {
  const c = new pg.Client(url);
  await c.connect();
  try {
    await c.query("BEGIN");
    const {
      rows: [r],
    } = await c.query(
      "SELECT current_database() nome, (SELECT count(*) FROM usuarios)+(SELECT count(*) FROM fin_titulos)+(SELECT count(*) FROM parceiros)+(SELECT count(*) FROM lancamentos)+(SELECT count(*) FROM categorias) AS n",
    );
    if (r.nome !== ["crac_qa", "crac_e2e"][i] || Number(r.n) !== 0)
      throw new Error("Use bancos novos sem qualquer dado operacional.");
    if (i === 0) {
      await c.query(
        "INSERT INTO categorias(nome,tipo) VALUES('Natureza de teste','despesa');UPDATE cmp_parametros SET natureza_padrao_id=(SELECT id FROM categorias WHERE nome='Natureza de teste')",
      );
    } else {
      await c.query(`INSERT INTO centros_custo(nome,codigo) VALUES('Alimentação fictícia','ALI');
UPDATE nut_parametros SET centro_custo_id=(SELECT id FROM centros_custo WHERE codigo='ALI');
INSERT INTO parceiros(tipo_pessoa,nome,papeis) VALUES('PJ','Teste dos cenários','{fornecedor}');
INSERT INTO categorias(nome,tipo) VALUES('R teste','receita'),('D teste','despesa');
UPDATE cmp_parametros SET natureza_padrao_id=(SELECT id FROM categorias WHERE nome='D teste'),pedido_direto_permitido=true,pedido_direto_limite=2000;
UPDATE jur_tipos SET condicao_ativacao='assinatura',natureza_id=(SELECT id FROM categorias WHERE nome='R teste'),centro_custo_id=(SELECT id FROM centros_custo WHERE codigo='COM') WHERE codigo='patrocinio'`);
      for (const [mail, perfil] of Object.entries({
        nutri: "nutricao",
        cozinha: "cozinha",
        comissao: "executivo",
        comprador: "compras",
        almox: "almoxarifado",
        fin2: "financeiro",
        comercial: "comercial",
        juridico: "juridico",
        presidente: "presidencia",
        treinador20: "comissao",
      })) {
        const u = (
          await c.query(
            "INSERT INTO usuarios(nome,email,senha_hash,perfil,trocar_senha) VALUES($1,$2,'x',$3,false) RETURNING id",
            [mail, mail + "@teste.local", perfil],
          )
        ).rows[0].id;
        await c.query(
          "INSERT INTO usuario_entidades SELECT $1,id FROM entidades WHERE nome_curto='CRAC'",
          [u],
        );
      }
    }
    await c.query("COMMIT");
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    await c.end();
  }
}
