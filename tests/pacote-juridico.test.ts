import { it, expect } from "vitest";
import { Document, Packer, Paragraph } from "docx";
import { montar } from "@/server/governanca/minutas";
import { sha } from "@/server/governanca/base";
import { blocosDoDocx } from "@/server/juridico/documentos";
it("minutas de dois modelos usam a mesma proposta, rejeitam alteração e campo ausente", async () => {
  const modelos = await Promise.all(
    ["Trabalho", "Auxílio"].map(async (id) => {
      const arquivo = await Packer.toBuffer(
        new Document({
          sections: [
            {
              children: [
                new Paragraph(
                  id +
                    " {situacao_documento} {proposta_id} v{proposta_versao} {parte_nome} {clube_nome} {vigencia_inicio}",
                ),
              ],
            },
          ],
        }),
      );
      return {
        id,
        arquivo,
        hash: sha(arquivo),
        obrigatorios: "vigencia_inicio",
      };
    }),
  );
  const dados = {
    situacao_documento: "Minuta",
    proposta_id: "Teste",
    proposta_versao: "7",
    parte_nome: "Atleta sintético",
    clube_nome: "Entidade teste",
    clube_cnpj: "Teste",
    parte_documento: "Teste",
    objeto: "Teste",
    vigencia_inicio: "01/01/2027",
  };
  const { zip, resumo } = montar(dados, modelos);
  for (const i of [1, 2])
    expect(
      blocosDoDocx(zip.file("minuta-" + i + ".docx")!.asNodeBuffer()).blocos[0]
        .texto,
    ).toContain("Teste v7 Atleta sintético");
  expect(montar({ ...dados, proposta_versao: "8" }, modelos).resumo).not.toBe(
    resumo,
  );
  expect(() => montar({ ...dados, vigencia_inicio: "" }, modelos)).toThrow(
    /obrigatório/,
  );
  expect(() =>
    montar(dados, [{ ...modelos[0], hash: "incompatível" }]),
  ).toThrow(/alterado/);
});
