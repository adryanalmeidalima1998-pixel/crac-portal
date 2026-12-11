"use server";
import { revalidatePath } from "next/cache";
import { exigirArea } from "../auth";
import * as a from "../almoxarifado";
import { ErroCompras } from "../compras/requisicoes";
import { ErroEstoque } from "../estoque";
import { z } from "zod";
export async function operarEstoque(op: string, f: FormData) {
  const u = await exigirArea("estoque");
  const d = Object.fromEntries(f);
  try {
    switch (op) {
      case "repor": {
        const itens = f
          .getAll("item_id")
          .map((item_id) => ({ item_id, quantidade: f.get("q_" + item_id) }));
        await a.requisitarReposicao(
          u,
          a.ReposicaoEntrada.parse({ ...d, itens }),
        );
        break;
      }
      case "politica":
        await a.definirPolitica(
          u,
          z.enum(["medio", "referencia"]).parse(d.politica),
        );
        break;
      case "abrir":
        await a.abrirInventario(
          u,
          a.AbrirInventario.parse({ ...d, incluir_zerados: d.incluir_zerados === "on" }),
        );
        break;
      case "contar":
        await a.registrarContagem(
          u,
          a.Contagem.parse({
            ...d,
            linhas: [
              {
                item_id: d.item_id,
                quantidade: d.quantidade,
                justificativa: d.justificativa,
              },
            ],
          }),
        );
        break;
      case "enviar":
        await a.enviarContagem(u, String(d.inventario_id));
        break;
      case "decidir":
        await a.decidirInventario(
          u,
          String(d.inventario_id),
          z.enum(["autorizar", "recontar", "cancelar"]).parse(d.decisao),
          z.string().trim().max(500).optional().parse(d.motivo) || null,
        );
        break;
      case "entregar": {
        const itens = f
          .getAll("item_id")
          .map((id) => ({ item_id: id, quantidade: f.get("q_" + id) }))
          .filter((i) => Number(i.quantidade) > 0);
        await a.entregarKit(u, a.EntregaKit.parse({ ...d, itens }));
        break;
      }
      case "devolver":
        await a.devolverKit(u, a.DevolucaoKit.parse(d));
        break;
      default:
        return "Operação inválida.";
    }
  } catch (e) {
    if (e instanceof ErroEstoque || e instanceof ErroCompras) return e.message;
    if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Confira os campos da operação.";
    throw e;
  }
  revalidatePath("/", "layout");
  return "Registrado.";
}
