"use server";
import { carregar, criarInsercao } from "../comercial/onda";
import { ensaio } from "../governanca/integracoes";
import { modelos } from "../governanca/modelos";
import { processar } from "../governanca/motor";
import { ErroGerencial } from "../finance/gerencial";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "../auth";
import { transaction, one } from "../db";
import { acesso, evento, exigir, reforcar } from "../governanca/base";
import { Falha } from "../fiscal/arquivos";
import {
  gravacaoLiberada,
  ErroFinanceiro,
  NovaBaixa,
  baixarParcela,
} from "../finance/titulos";
import * as t from "../finance/tesouraria";
import { ErroFornecedor } from "../fornecedores/regras";
export async function fluxo(
  _: null | { erro?: string; ok?: string },
  f: FormData,
) {
  try {
    const u = await usuarioAtual();
    exigir(u && !u.trocar_senha, "Atualize a sessão.");
    const v = (k: string) => String(f.get(k) ?? "").trim(),
      id = v("id"),
      op = v("op"),
      sim = v("decisao") === "sim",
      d = Object.fromEntries(f);
    let ok = "Registro salvo.";
    if (op === "baixar")
      exigir(
        gravacaoLiberada(),
        "Baixa indisponível até a aprovação do canal oficial.",
      );
    if (["decidir", "baixar"].includes(op))
      await reforcar(u, String(d.senha), v("otp"));
    switch (op) {
      case "onda":
        ok = await carregar(
          u,
          z.uuid().parse(v("entidade")),
          f.get("arquivo") as File,
        );
        break;
      case "unidadeTV":
        ok = await criarInsercao(
          u,
          z.uuid().parse(v("entidade")),
          z.uuid().parse(id),
          v("codigo"),
        );
        break;
      case "ensaio":
        ok = await ensaio(u, z.uuid().parse(id), v("simular") === "falha");
        break;
      case "lido":
        await transaction(async (c) => {
          const r = (
            await c.query("SELECT * FROM gov_processos WHERE id=$1 FOR SHARE", [
              id,
            ])
          ).rows[0];
          exigir(r && r.versao === Number(v("versao")), "Atualize a versão.");
          await acesso(
            u,
            r.entidade,
            r.autor === u.id ? [u.perfil] : modelos[r.tipo].leitura.split(","),
          );
          await evento(c, u, r.entidade, "ciencia", id, "ciência", {
            versao: r.versao,
          });
        });
        break;
      case "processo":
        ok = await processar(u, f, modelos);
        break;
      case "banco":
        await t.cadastrar(
          u,
          t.Banco.parse(d),
          d.prova as File,
          String(d.senha),
          v("otp"),
        );
        break;
      case "revisao":
        await t.revisarBanco(
          u,
          id,
          sim,
          v("canal"),
          v("referencia"),
          String(d.senha),
          v("otp"),
        );
        break;
      case "solicitar":
        await transaction((c) => t.solicitar(c, u, t.PedidoPg.parse(d)));
        break;
      case "decidir":
        await transaction((c) => t.decidir(c, u, id, sim, v("motivo")));
        break;
      case "ciencia":
        await transaction(async (c) => {
          const r = (
            await c.query(
              "SELECT entidade FROM fin_correcoes WHERE id=$1 AND situacao='rascunho' FOR UPDATE",
              [id],
            )
          ).rows[0];
          exigir(r, "Rascunho inválido.");
          await acesso(u, r.entidade, ["financeiro", "admin"]);
          await c.query(
            "UPDATE fin_correcoes SET situacao='ciente' WHERE id=$1",
            [id],
          );
          await evento(c, u, r.entidade, "banco", id, "ciência");
        });
        break;
      case "baixar": {
        const a = await one(
          "SELECT * FROM fin_autorizacoes WHERE id=$1 AND estado='autorizada'",
          [id],
        );
        exigir(
          a && v("confirmo") === "sim",
          "Confirme a liquidação efetiva no banco.",
        );
        const comprovante =
          v("comprovante") ||
          v("anexado") ||
          (await t.prepararProva(u, id, d.prova as File));
        await baixarParcela(
          u,
          NovaBaixa.parse({
            ...a,
            parcela_id: a.parcela,
            conta_id: a.conta,
            autorizacao: id,
            data_baixa: v("data_baixa"),
            comprovante,
            favorecido: v("favorecido"),
            chave_envio: id,
          }),
        );
        ok = "Baixa registrada.";
        break;
      }
      default:
        throw new Falha("Operação desconhecida.");
    }
    revalidatePath("/", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof z.ZodError)
      return {
        erro:
          "Confira os campos " +
          e.issues.map((i) => i.path.join(".")).join(", "),
      };
    if (
      e instanceof ErroGerencial ||
      e instanceof Falha ||
      e instanceof ErroFinanceiro ||
      e instanceof ErroFornecedor
    )
      return { erro: e.message };
    if ((e as { code?: string }).code === "23505")
      return {
        erro: "Registro ou documento já utilizado. Confira o histórico.",
      };
    return {
      erro: "Operação interrompida. Confira os dados e a disponibilidade do serviço.",
    };
  }
}
