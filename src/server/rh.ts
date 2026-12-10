import "server-only";
import { idsEntidades } from "./entidades";
import { transaction } from "./db";
import type { Usuario } from "./auth";
import {
  autorizar,
  campo,
  texto,
  id,
  dia,
  inteiro,
  auditar,
  ErroRotina,
} from "./rotinas";
export async function gravarRH(u: Usuario, op: string, f: FormData) {
  autorizar(
    u,
    "rh.operacao",
    ["quarto", "ocupar"].includes(op) ? "movimentar" : "cadastrar",
  );
  const ents = await idsEntidades(u);
  await transaction(async (c) => {
    let alvo: string;
    switch (op) {
      case "vinculo": {
        const pessoa = id(f, "pessoa");
        const r = await c.query(
          "INSERT INTO rh_vinculos(pessoa,setor,funcao,inicio,fim) SELECT id,$2,$3,$4,$5 FROM parceiros WHERE id=$1 AND ativo AND tipo_pessoa='PF' RETURNING id",
          [
            pessoa,
            texto(f, "setor"),
            texto(f, "funcao"),
            dia(f, "inicio"),
            campo(f, "fim") || null,
          ],
        );
        if (!r.rowCount)
          throw new ErroRotina("Selecione uma pessoa física ativa.");
        alvo = r.rows[0].id;
        break;
      }
      case "documento": {
        const arq = f.get("arquivo");
        if (!(arq instanceof File) || !arq.size || arq.size > 800000)
          throw new ErroRotina("Envie um PDF de até 800 KB.");
        const bytes = Buffer.from(await arq.arrayBuffer());
        if (bytes.subarray(0, 5).toString() !== "%PDF-")
          throw new ErroRotina("Arquivo PDF inválido.");
        alvo = (
          await c.query(
            "INSERT INTO rh_documentos(pessoa,nome,validade,arquivo,criado_por) VALUES($1,$2,$3,$4,$5) RETURNING id",
            [
              id(f, "pessoa"),
              texto(f, "nome"),
              campo(f, "validade") || null,
              bytes,
              u.id,
            ],
          )
        ).rows[0].id;
        break;
      }
      case "alerta":
        await c.query("UPDATE rh_parametros SET alerta_dias=$1", [
          inteiro(f, "dias", 0, 365),
        ]);
        alvo = "alerta";
        break;
      case "escala": {
        const r = await c.query(
          `INSERT INTO rh_escalas(vinculo,equipe,local,inicio,fim) SELECT id,$2,$3,$4,$5 FROM rh_vinculos WHERE id=$1 AND inicio<=$4::timestamp::date AND (fim IS NULL OR fim>=$5::timestamp::date) RETURNING id`,
          [
            id(f, "vinculo"),
            texto(f, "equipe"),
            texto(f, "local"),
            campo(f, "inicio"),
            campo(f, "fim"),
          ],
        );
        if (!r.rowCount)
          throw new ErroRotina("Escala fora do período do vínculo.");
        alvo = r.rows[0].id;
        break;
      }
      case "quarto":
        if (
          !(
            await c.query(
              "SELECT 1 FROM pat_imoveis WHERE id=$1 AND entidade_id=ANY($2) AND situacao<>'desativado'",
              [id(f, "imovel"), ents],
            )
          ).rowCount
        )
          throw new ErroRotina("Imóvel fora do acesso.");
        alvo = (
          await c.query(
            "INSERT INTO rh_quartos(imovel,nome,capacidade) VALUES($1,$2,$3) RETURNING id",
            [id(f, "imovel"), texto(f, "nome"), inteiro(f, "capacidade")],
          )
        ).rows[0].id;
        break;
      case "ocupar": {
        const pessoa = id(f, "pessoa"),
          quarto = id(f, "quarto"),
          inicio = dia(f, "inicio"),
          saida = campo(f, "saida") || null;
        if (saida && saida <= inicio)
          throw new ErroRotina("A saída precisa ser posterior à entrada.");
        const elegivel = await c.query(
          `SELECT id FROM parceiros p WHERE id=$1 AND (EXISTS(SELECT 1 FROM squad WHERE parceiro_id=p.id AND ativo) OR EXISTS(SELECT 1 FROM rh_vinculos WHERE pessoa=p.id AND inicio<=$2 AND (fim IS NULL OR fim>=$2))) FOR UPDATE`,
          [pessoa, inicio],
        );
        if (!elegivel.rowCount)
          throw new ErroRotina(
            "Selecione um atleta ou colaborador com vínculo ativo.",
          );
        const q = (
          await c.query(
            "SELECT q.capacidade FROM rh_quartos q JOIN pat_imoveis i ON i.id=q.imovel WHERE q.id=$1 AND i.entidade_id=ANY($2) FOR UPDATE OF q",
            [quarto, ents],
          )
        ).rows[0];
        if (!q) throw new ErroRotina("Quarto inexistente.");
        if (
          (
            await c.query(
              "SELECT 1 FROM rh_ocupacoes o JOIN rh_quartos q ON q.id=o.quarto JOIN pat_imoveis i ON i.id=q.imovel WHERE o.pessoa=$1 AND daterange(o.inicio,o.saida) @> $2::date AND NOT(i.entidade_id=ANY($3))",
              [pessoa, inicio, ents],
            )
          ).rowCount
        )
          throw new ErroRotina("Mudança entre unidades fora do seu acesso.");
        await c.query(
          "UPDATE rh_ocupacoes SET saida=$2 WHERE pessoa=$1 AND inicio<$2 AND (saida IS NULL OR saida>$2)",
          [pessoa, inicio],
        );
        if (
          (
            await c.query(
              "SELECT 1 FROM rh_ocupacoes WHERE pessoa=$1 AND daterange(inicio,saida) && daterange($2,$3)",
              [pessoa, inicio, saida],
            )
          ).rowCount
        )
          throw new ErroRotina("Já existe ocupação nesse período.");
        const lotado = await c.query(
          `WITH datas AS (SELECT $2::date AS d UNION SELECT inicio FROM rh_ocupacoes WHERE quarto=$1 AND inicio >= $2 AND ($3::date IS NULL OR inicio<$3))
     SELECT d FROM datas WHERE (SELECT count(*) FROM rh_ocupacoes o WHERE o.quarto=$1 AND daterange(o.inicio,o.saida) @> d)>=$4`,
          [quarto, inicio, saida, q.capacidade],
        );
        if (lotado.rowCount)
          throw new ErroRotina("Capacidade excedida no período selecionado.");
        alvo = (
          await c.query(
            "INSERT INTO rh_ocupacoes(pessoa,quarto,inicio,saida,criado_por) VALUES($1,$2,$3,$4,$5) RETURNING id",
            [pessoa, quarto, inicio, saida, u.id],
          )
        ).rows[0].id;
        break;
      }
      default:
        throw new ErroRotina("Operação inválida.");
    }
    await auditar(c, u, "rh." + op, alvo);
  });
}
