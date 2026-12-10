import { usuarioAtual } from "@/server/auth";
import { excel, respostaExcel } from "@/server/excel";
import { permite } from "@/lib/permissoes";

export const dynamic = "force-dynamic";

/** Modelo da planilha comercial (enquanto a planilha real não chega). */
export async function GET() {
  const u = await usuarioAtual();
  if (!u || !permite(u.perfil, "com.crm", "ver")) return new Response("Não encontrado.", { status: 404 });
  const buf = await excel([
    { nome: "Oportunidades", linhas: [
      ["Patrocinador", "CNPJ", "Contato", "E-mail", "Telefone", "Cota", "Etapa", "Valor", "Responsável", "Próximo passo", "Data de retorno", "Contrapartidas", "Temporada", "Observações"],
      ["Supermercado Exemplo Ltda", "", "João Lima", "joao@exemplo.com.br", "(64) 99999-0000", "Master", "Proposta enviada", "R$ 120.000,00", "", "Enviar minuta", "15/01/2027", "Placa de campo; Frente da camisa", "2027", ""],
      ["Auto Peças Exemplo", "", "Ana Souza", "", "", "Ouro", "Negociação", "45.500,50", "", "Ajustar valor", "20/01/2027", "Manga da camisa", "2027", ""],
    ] },
    { nome: "Instruções", linhas: [
      ["Campo", "Como preencher"],
      ["Patrocinador", "Obrigatório. Nome da empresa (ou use o CNPJ para casar com o cadastro)."],
      ["Etapa", "Prospecção, Primeiro contato, Proposta enviada, Negociação, Contratado ou Perdido (aceita variações como 'fechado', 'em negociação')."],
      ["Valor", "Formato brasileiro: 120.000,00 ou R$ 120.000,00."],
      ["Data de retorno", "dd/mm/aaaa."],
      ["Contrapartidas", "Separe com ponto e vírgula."],
      ["Temporada", "Ano. Se vazio, vale a temporada escolhida na importação."],
      ["Deduplicação", "Patrocinador + cota + temporada identificam a oportunidade: reimportar atualiza, não duplica. Célula vazia não apaga o que já existe."],
    ] },
  ]);
  return respostaExcel(buf, "modelo-planilha-comercial.xlsx");
}
