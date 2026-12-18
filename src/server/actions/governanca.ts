"use server";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "../auth";
import { ContaForm, salvarConta } from "../finance/contas";
import { ErroGerencial } from "../finance/gerencial";
export type EstadoGovernanca = { erro?: string; ok?: string } | null;
export async function contaAction(
  _: EstadoGovernanca,
  f: FormData,
): Promise<EstadoGovernanca> {
  try {
    const u = await usuarioAtual();
    if (!u || u.trocar_senha) return { erro: "Sessão inválida." };
    if (
      f.get("saldo_validado") === "on" &&
      !String(f.get("saldo_inicial") ?? "").trim()
    )
      return {
        erro: "Informe o saldo inicial conferido, inclusive se for zero.",
      };
    const d = ContaForm.safeParse({
      ...Object.fromEntries(f),
      saldo_validado: f.get("saldo_validado") === "on",
      confirmar: f.get("confirmar") === "on",
      ativa: f.get("ativa") === "on",
    });
    if (!d.success) return { erro: d.error.issues[0].message };
    await salvarConta(u, d.data);
    revalidatePath("/financeiro/contas");
    return { ok: "Conta registrada." };
  } catch (e) {
    return {
      erro:
        e instanceof ErroFinanceiro || e instanceof ErroGerencial
          ? e.message
          : "Não foi possível gravar. Confira os campos e a duplicidade de conta.",
    };
  }
}
import { z } from "zod";
import { abrirAdiantamento, ErroFinanceiro } from "../finance/titulos";
import {
  designarAutoridade,
  FonteForm,
  RubricaForm,
  RateioForm,
  AditivoForm,
  DesembolsoForm,
  criarFonte,
  criarRubrica,
  classificarOrigem,
  ativarFonte,
  aprovarAditivo,
  cadastrarDesembolso,
  encerrarFonte,
} from "../finance/fontes";
export async function fonteAction(
  _: EstadoGovernanca,
  f: FormData,
): Promise<EstadoGovernanca> {
  try {
    const u = await usuarioAtual();
    if (!u || u.trocar_senha) return { erro: "Sessão inválida." };
    const obj = Object.fromEntries(f),
      acao = String(f.get("acao"));
    switch (acao) {
      case "autoridade":
        await designarAutoridade(
          u,
          String(f.get("fonte_id")),
          String(f.get("perfil")),
          String(f.get("autorizacao") ?? ""),
        );
        break;
      case "adiantar":
        await abrirAdiantamento(
          u,
          z
            .object({
              pedido: z.uuid(),
              chave: z.uuid(),
              limite: z.coerce.number().positive().multipleOf(0.01),
              vencimento: z.iso.date(),
              evidencia: z.string().trim().min(5).max(1000),
            })
            .parse(obj),
        );
        break;
      case "criar":
        await criarFonte(u, FonteForm.parse(obj));
        break;
      case "rubrica":
        await criarRubrica(
          u,
          RubricaForm.parse({ ...obj, tipos: f.getAll("tipos") }),
        );
        break;
      case "ativar":
        await ativarFonte(
          u,
          String(f.get("fonte_id")),
          String(f.get("evidencia")),
        );
        break;
      case "aditivo":
        await aprovarAditivo(u, AditivoForm.parse(obj));
        break;
      case "encerrar":
        await encerrarFonte(
          u,
          String(f.get("fonte_id")),
          String(f.get("evidencia")),
        );
        break;
      case "desembolso":
        await cadastrarDesembolso(u, DesembolsoForm.parse(obj));
        break;
      case "rateio": {
        const [origem, id] = String(f.get("origem")).split(":");
        const linhas = Array.from(
          { length: Math.min(50, Number(f.get("qtd")) || 0) },
          (_, i) => ({
            fonte_id: f.get("fonte_" + i),
            rubrica_id: f.get("rubrica_" + i) || "",
            tipo: f.get("tipo_" + i),
            valor: f.get("valor_" + i),
            evidencia: f.get("evidencia_" + i),
          }),
        ).filter((x) => x.fonte_id);
        await classificarOrigem(
          u,
          RateioForm.parse({
            origem,
            id,
            linhas,
            programa: obj.programa,
            gasto: obj.gasto,
          }),
        );
        break;
      }
      default:
        return { erro: "Ação desconhecida." };
    }
    revalidatePath("/financeiro/fontes");
    return { ok: "Registro concluído." };
  } catch (e) {
    return {
      erro:
        e instanceof ErroFinanceiro || e instanceof ErroGerencial
          ? e.message
          : e instanceof Error && e.name === "ZodError"
            ? "Confira todos os campos obrigatórios."
            : "Não foi possível gravar. Confira os dados e tente novamente.",
    };
  }
}
import { mapearCentroDepartamento, ErroCadastro } from "../cadastros";
export async function mapaDepartamentoAction(
  _: EstadoGovernanca,
  f: FormData,
): Promise<EstadoGovernanca> {
  try {
    const u = await usuarioAtual();
    if (!u || u.trocar_senha) return { erro: "Sessão inválida." };
    await mapearCentroDepartamento(
      u,
      String(f.get("centro")),
      String(f.get("departamento")),
      String(f.get("inicio")),
      String(f.get("motivo")),
    );
    revalidatePath("/configuracoes/centros-de-custo");
    return { ok: "Mapeamento registrado." };
  } catch (e) {
    return {
      erro:
        e instanceof ErroCadastro
          ? e.message
          : "Não foi possível registrar o mapeamento.",
    };
  }
}
import { previaDocumentoContas } from "../finance/contas";
export async function previaContasAction(
  _:
    Awaited<ReturnType<typeof previaDocumentoContas>> | { erro: string } | null,
  f: FormData,
) {
  try {
    const u = await usuarioAtual(),
      arq = f.get("documento");
    if (!u || !(arq instanceof File))
      return { erro: "Sessão ou arquivo inválido." };
    return await previaDocumentoContas(u, arq);
  } catch (e) {
    return {
      erro:
        e instanceof ErroFinanceiro || e instanceof ErroGerencial
          ? e.message
          : "Não foi possível ler o documento.",
    };
  }
}
