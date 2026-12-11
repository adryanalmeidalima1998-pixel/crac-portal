"use server";
import { revalidatePath } from "next/cache";
import { exigirLogin } from "../auth";
import { alterarEscala, salvarTarefa, salvarViagem } from "../futebol/operacao";
import { ErroFutebol } from "../futebol/elenco";
import { z } from "zod";
export async function operarJogo(id: string, acao: string, f: FormData) {
  const u = await exigirLogin();
  try {
    if (acao === "tarefa") await salvarTarefa(u, id, f);
    else if (acao === "viagem") await salvarViagem(u, id, f);
    else if (acao === "salvar" || acao === "publicar")
      await alterarEscala(u, id, f, acao === "publicar");
    else return "Operação inválida.";
  } catch (e) {
    if (e instanceof ErroFutebol) return e.message;
    if (e instanceof z.ZodError)
      return "Confira os campos e o horário informado.";
    throw e;
  }
  revalidatePath("/operacoes/" + id);
  return acao === "publicar"
    ? "Escalação liberada para os destinatários selecionados."
    : "Alterações salvas.";
}
