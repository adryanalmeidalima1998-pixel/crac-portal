"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "../auth";
import { idsEntidades } from "../entidades";
import { transaction } from "../db";
import { anexar, exigir, Falha, fiscal } from "../fiscal/arquivos";
import {
  aprovarMatriz,
  conferir,
  evento,
  Matriz,
  Revisao,
} from "../fiscal/revisao";
import { documentoTravado, RecebimentoEntrada } from "../compras/recebimentos";
import { hojeBR } from "@/lib/periodo";
import { ErroCompras } from "../compras/requisicoes";
import { ErroFornecedor } from "../fornecedores/regras";
import { ErroFinanceiro } from "../finance/titulos";
import {
  ajustar,
  aprovarPolitica,
  Politica,
  Proposta,
  registrarProposta,
} from "../compras/politica";

export async function executar(
  _: { erro?: string; ok?: string } | null,
  f: FormData,
) {
  const u = await usuarioAtual();
  if (!u || u.trocar_senha) return { erro: "Valide sua sessão." };
  const ler = (k: string) => String(f.get(k) ?? "").trim(),
    opt = (k: string) => ler(k) || null;
  const op = ler("op"),
    id = ler("id"),
    motivo = ler("motivo"),
    campos = Object.fromEntries(f);
  try {
    if (op === "anexar")
      await anexar(
        u,
        z.uuid().parse(id),
        ler("uso"),
        f.get("arquivo") as File,
        ler("ocr") === "on",
      );
    else
      await transaction(async (c) => {
        if (op === "politica")
          return aprovarPolitica(
            c,
            u,
            Politica.parse({
              ...campos,
              fonte: opt("fonte"),
              tesoureiro: opt("tesoureiro"),
              delegacao: opt("delegacao"),
              avisar: opt("avisar"),
              feriados: ler("feriados")
                .split(/[ ,\n]+/)
                .filter(Boolean),
              uteis: ler("calendario") === "uteis",
            }),
          );
        if (op === "matriz") return aprovarMatriz(c, u, Matriz.parse(campos));
        if (op === "entrada") {
          exigir(
            fiscal(u) && (await idsEntidades(u)).includes(ler("entidade")),
            "Entidade não autorizada.",
          );
          const fornecedor = z.uuid().parse(ler("fornecedor"));
          const d = RecebimentoEntrada.shape.documento.parse(campos);
          exigir(
            d.municipio &&
              d.apresentacao &&
              d.apresentacao >= d.data_emissao &&
              d.apresentacao <= hojeBR().iso &&
              (!["nfe"].includes(d.tipo) || d.chave_acesso),
            "Confira município, chave e datas.",
          );
          exigir(
            (
              await c.query(
                "SELECT 1 FROM parceiros WHERE id=$1 AND ativo AND documento IS NOT NULL",
                [fornecedor],
              )
            ).rowCount,
            "Identifique o emissor no cadastro.",
          );
          const doc = await documentoTravado(
            c,
            u,
            ler("entidade"),
            fornecedor,
            d,
          );
          exigir(
            doc.novo,
            "Documento duplicado. Localize o registro anterior.",
          );
          await evento(c, u, doc.id, "triagem", { origem: ler("referencia") });
          return;
        }
        z.uuid().parse(id);
        if (op === "proposta")
          return registrarProposta(
            c,
            u,
            id,
            Proposta.parse({
              ...campos,
              link: opt("link"),
              itens: f
                .getAll("equivalente")
                .map((e, i) => ({
                  equivalente: e,
                  quantidade: f.getAll("quantidade")[i],
                  preco: f.getAll("preco")[i],
                })),
            }),
          );
        if (["excecao", "ciencia", "reabrir"].includes(op))
          return ajustar(c, u, id, op, motivo, ler("tipo"), ler("arquivo"));
        exigir(fiscal(u), "Acesso restrito ao Financeiro.");
        const doc = (
          await c.query(
            "SELECT * FROM fin_documentos_fiscais WHERE id=$1 AND entidade_id=ANY($2::uuid[]) FOR UPDATE",
            [id, await idsEntidades(u)],
          )
        ).rows[0];
        exigir(doc, "Documento indisponível.");
        if (op === "conferir") {
          const retencoes = f.getAll("tributo").map((tipo, i) => {
            const v = (campo: string) =>
              String(f.getAll(campo)[i] ?? "").trim();
            return {
              tipo,
              situacao: v("situacao"),
              tomador: v("cargo") === "tomador",
              base: v("base"),
              aliquota: v("aliquota"),
              valor: v("valor"),
              fundamento: v("fundamento"),
              inicio: v("inicio"),
              fim: v("fim"),
              orgao: v("orgao") || null,
              guia: v("guia") || null,
              vencimento: v("vencimento") || null,
            };
          });
          await conferir(
            c,
            u,
            id,
            Revisao.parse({
              ...campos,
              matriz: opt("matriz"),
              ambigua: ler("legivel") !== "on",
              cancelada: ler("ativa") !== "on",
              itens: ler("itens") === "on",
              retencoes,
            }),
          );
          return;
        }
        exigir(motivo.length >= 8, "Informe o motivo e o procedimento.");
        if (op === "fechar") {
          exigir(doc.estado === "conferido", "Conferência necessária.");
          await c.query(
            "UPDATE fin_documentos_fiscais SET estado='fechado' WHERE id=$1",
            [id],
          );
        } else if (op === "cancelar") {
          exigir(
            ["pendente", "conferido"].includes(doc.estado),
            "Documento indisponível para cancelamento.",
          );
          const ts = (
            await c.query(
              "SELECT id FROM fin_titulos WHERE origem_tipo='documento_fiscal' AND split_part(origem_id,'#',1)=$1 FOR UPDATE",
              [id],
            )
          ).rows.map((t) => t.id);
          exigir(
            !(
              await c.query(
                "SELECT 1 FROM fin_baixas b JOIN fin_parcelas p ON p.id=b.parcela_id WHERE p.titulo_id=ANY($1::uuid[]) AND b.estornada_em IS NULL",
                [ts],
              )
            ).rowCount,
            "Estorne as baixas ativas antes de cancelar.",
          );
          await c.query(
            "UPDATE fin_titulos SET cancelado_em=now(),cancelado_por=$2,motivo_cancelamento=$3 WHERE id=ANY($1::uuid[])",
            [ts, u.id, motivo],
          );
          await c.query(
            "UPDATE fin_documentos_fiscais SET estado='cancelado',titulo_id=NULL,titulo_situacao='dispensado' WHERE id=$1",
            [id],
          );
        } else
          exigir(
            ["retificacao", "pendencia", "reclassificacao"].includes(op),
            "Ação inválida.",
          );
        await evento(c, u, id, op, {
          motivo,
          competenciaOriginal: doc.revisao?.competencia ?? doc.data_emissao,
          competenciaDestino: opt("competenciaDestino"),
        });
      });
    revalidatePath("/compras", "layout");
    revalidatePath("/financeiro", "layout");
    return {
      ok:
        op === "anexar"
          ? "Arquivo verificado e preservado."
          : "Registro salvo.",
    };
  } catch (e) {
    if (e instanceof z.ZodError)
      return {
        erro:
          "Confira os campos obrigatórios, datas e valores. Campo " +
          e.issues[0]?.path.join(" / "),
      };
    if (
      e instanceof Falha ||
      e instanceof ErroCompras ||
      e instanceof ErroFinanceiro ||
      e instanceof ErroFornecedor
    )
      return { erro: e.message };
    return {
      erro: "Não foi possível concluir. Confira duplicidade, vigência e vínculos.",
    };
  }
}
