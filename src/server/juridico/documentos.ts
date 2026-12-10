import "server-only";
import {
  AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, Packer, Paragraph, ShadingType, TextRun,
} from "docx";
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";

/**
 * Modelo de demonstração (Word) por tipo de contrato, com os campos {entre chaves} marcados em
 * amarelo. Sai claramente identificado como não aprovado pelo jurídico. Quando o jurídico envia o
 * modelo oficial, ele substitui este (mesmos campos).
 */
type TipoDemo = { codigo: string; nome: string; papel_clube: string; papel_parte: string };

const campo = (t: string) => new TextRun({ text: t, highlight: "yellow" });
const txt = (t: string, o: { bold?: boolean } = {}) => new TextRun({ text: t, bold: o.bold });
const p = (...runs: TextRun[]) => new Paragraph({ children: runs, spacing: { after: 120 }, alignment: AlignmentType.JUSTIFIED });
const clausula = (n: number, titulo: string) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: `CLÁUSULA ${n}ª · ${titulo.toUpperCase()}`, bold: true })], spacing: { before: 240, after: 120 } });

const OBRIGACOES: Record<string, { clube: string[]; parte: string[] }> = {
  locacao: {
    clube: ["entregar o espaço em condições de uso na data de início da vigência;", "garantir o uso pacífico do espaço durante a vigência;"],
    parte: ["pagar o aluguel nas datas combinadas;", "usar o espaço somente para a finalidade descrita no objeto e devolvê-lo no estado em que o recebeu;"],
  },
  patrocinio: {
    clube: ["expor a marca nos espaços e materiais descritos no objeto e nos anexos;", "enviar relatório de exposição ao final de cada período;"],
    parte: ["pagar as cotas nas datas combinadas;", "fornecer as artes e os arquivos da marca com antecedência mínima combinada;"],
  },
  prestacao_servicos: {
    clube: ["pagar pelos serviços aceitos nas datas combinadas;", "dar acesso às informações e locais necessários;"],
    parte: ["executar os serviços descritos no objeto com qualidade e no prazo;", "emitir o documento fiscal correspondente a cada pagamento;"],
  },
  imagem_atleta: {
    clube: ["pagar os valores da cessão nas datas combinadas;", "usar a imagem apenas nas finalidades descritas no objeto;"],
    parte: ["ceder o uso da imagem nos termos do objeto durante a vigência;", "participar das ações de divulgação combinadas;"],
  },
};

export async function modeloDemonstracao(t: TipoDemo): Promise<Buffer> {
  const ob = OBRIGACOES[t.codigo] ?? { clube: ["cumprir o disposto neste instrumento;"], parte: ["cumprir o disposto neste instrumento;"] };
  const aviso = new Paragraph({
    shading: { type: ShadingType.CLEAR, fill: "FDECEA", color: "auto" },
    border: { top: { style: BorderStyle.SINGLE, size: 6, color: "B42318" }, bottom: { style: BorderStyle.SINGLE, size: 6, color: "B42318" } },
    alignment: AlignmentType.CENTER, spacing: { after: 240 },
    children: [new TextRun({ text: "MODELO DE DEMONSTRAÇÃO · NÃO APROVADO PELO JURÍDICO · REVISAR ANTES DE ASSINAR", bold: true, color: "B42318" })],
  });
  const doc = new Document({
    creator: "Portal de Gestão CRAC",
    title: `Minuta · ${t.nome}`,
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [
        new TextRun({ text: "{numero} · versão {versao} · {situacao_documento}", size: 16, color: "555555" }),
      ] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new TextRun({ text: "Minuta gerada pelo Portal de Gestão do CRAC em {data_geracao}. Campos destacados vieram do cadastro: confira antes de assinar.", size: 14, color: "777777" }),
      ] })] }) },
      children: [
        aviso,
        new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, children: [new TextRun({ text: "{especie_titulo}", bold: true, size: 30 })], spacing: { after: 60 } }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [campo("{numero}"), txt(" · "), campo("{tipo}")], spacing: { after: 240 } }),
        p(txt("{#contrato_inicial}Este instrumento é vinculado ao contrato inicial "), campo("{contrato_inicial}"), txt(", com efeito a partir de "), campo("{data_efeito}"), txt(".{/contrato_inicial}")),
        p(txt("Pelo presente instrumento, de um lado, "), campo("{clube_nome}"), txt(", inscrito no CNPJ sob o nº "), campo("{clube_cnpj}"), txt(", doravante "), txt("{clube_papel}", { bold: true }), txt(";")),
        p(txt("{#partes}e, de outro lado, "), campo("{nome}"), txt(", inscrito(a) sob o nº "), campo("{documento}"), txt("{#endereco}, com endereço em "), campo("{endereco}"), txt("{/endereco}{#representante}, neste ato representado(a) por "), campo("{representante}"), txt("{/representante}, doravante "), txt("{papel}", { bold: true }), txt(";{/partes}")),
        p(txt("têm entre si justo e acordado o que segue.")),
        clausula(1, "Objeto"),
        p(campo("{objeto}")),
        clausula(2, "Vigência"),
        p(txt("Este instrumento vigora de "), campo("{vigencia_inicio}"), txt(" a "), campo("{vigencia_fim}"), txt(".")),
        clausula(3, "Valor e forma de pagamento"),
        p(txt("O valor total é de "), campo("{valor_total}"), txt(" ("), campo("{valor_total_extenso}"), txt("), pago em "), campo("{parcelas_qtd}"), txt(" parcela(s) de "), campo("{valor_parcela}"), txt(", com periodicidade "), campo("{periodicidade}"), txt(" e primeiro vencimento em "), campo("{primeiro_vencimento}"), txt(".")),
        p(txt("Forma de pagamento: "), campo("{forma_pagamento}"), txt(".")),
        clausula(4, "Reajuste"),
        p(campo("{reajuste}")),
        clausula(5, `Obrigações do ${t.papel_clube}`),
        ...ob.clube.map((o, i) => p(txt(`5.${i + 1}. O ${t.papel_clube} se obriga a ${o}`))),
        clausula(6, `Obrigações do ${t.papel_parte}`),
        ...ob.parte.map((o, i) => p(txt(`6.${i + 1}. O ${t.papel_parte} se obriga a ${o}`))),
        clausula(7, "Rescisão"),
        p(txt("O descumprimento de qualquer cláusula permite a rescisão por escrito, respeitadas as parcelas já pagas e as obrigações vencidas até a data da rescisão.")),
        clausula(8, "Cláusulas específicas"),
        p(campo("{clausulas_especificas}")),
        clausula(9, "Anexos"),
        p(txt("{#anexos}Anexo: "), campo("{nome}"), txt("{#descricao} · {descricao}{/descricao}"), txt("{/anexos}{^anexos}Sem anexos.{/anexos}")),
        clausula(10, "Foro"),
        p(txt("Fica eleito o foro de "), campo("{foro}"), txt(" para dirimir as questões deste instrumento.")),
        new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 360, after: 480 }, children: [campo("{cidade}"), txt(", ____ de ______________ de ______.")] }),
        new Paragraph({ children: [txt("______________________________________")] }),
        new Paragraph({ spacing: { after: 360 }, children: [campo("{clube_nome}"), txt(" · {clube_papel}")] }),
        new Paragraph({ children: [txt("{#partes}______________________________________")] }),
        new Paragraph({ spacing: { after: 360 }, children: [campo("{nome}"), txt(" · {papel}{/partes}")] }),
        new Paragraph({ children: [txt("Testemunhas: 1) __________________________  2) __________________________")] }),
      ],
    }],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}

/** Preenche um modelo de Word ({campo}) com os dados. Erros de modelo viram mensagem legível. */
export function preencherModelo(modelo: Buffer, dados: Record<string, unknown>): Buffer {
  let doc: Docxtemplater;
  try {
    // A leitura do modelo já acusa laço sem fim ou chave mal fechada; o preenchimento, o resto.
    doc = new Docxtemplater(new PizZip(modelo), { paragraphLoop: true, linebreaks: true, nullGetter: () => "" });
    doc.render(dados);
  } catch (e) {
    const err = e as { properties?: { errors?: { properties?: { explanation?: string } }[] } };
    const det = err.properties?.errors?.map((x) => x.properties?.explanation).filter(Boolean).slice(0, 3).join("; ");
    throw new Error(`O modelo de Word tem campos com erro${det ? `: ${det}` : ""}.`);
  }
  return Buffer.from(doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" }));
}

/** Confere um modelo enviado: abre, preenche com dados de exemplo e diz quais campos ele usa. */
export function validarModelo(modelo: Buffer, exemplo: Record<string, unknown>) {
  let zip: PizZip;
  try { zip = new PizZip(modelo); } catch { throw new Error("O arquivo não é um Word (.docx) válido."); }
  if (!zip.file("word/document.xml")) throw new Error("O arquivo não é um Word (.docx) válido.");
  preencherModelo(modelo, exemplo);
  const xml = textoDoXml(zip.file("word/document.xml")!.asText()).join(" ");
  return [...new Set([...xml.matchAll(/\{([#/^]?[a-z_]+)\}/g)].map((m) => m[1]))];
}

const ENT: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const decod = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENT[m]).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

function textoDoXml(xml: string) {
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((par) =>
    decod((par.match(/<w:t[^>]*>[\s\S]*?<\/w:t>|<w:br\/>|<w:tab\/>/g) ?? [])
      .map((x) => (x === "<w:br/>" ? "\n" : x === "<w:tab/>" ? "\t" : x.replace(/<[^>]+>/g, ""))).join("")));
}

export type Bloco = { texto: string; titulo: boolean; destaque: boolean; centro: boolean };

/** Texto do Word preenchido, em blocos, para gerar o PDF com o mesmo conteúdo. */
export function blocosDoDocx(docx: Buffer): { blocos: Bloco[]; cabecalho: string } {
  const zip = new PizZip(docx);
  const xml = zip.file("word/document.xml")!.asText();
  const pars = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
  const blocos = pars.map((par) => {
    const texto = textoDoXml(par)[0] ?? "";
    const estilo = /<w:pStyle w:val="([^"]+)"/.exec(par)?.[1] ?? "";
    return {
      texto, titulo: /Heading|Title|Titulo|Ttulo/i.test(estilo), destaque: /w:fill="FDECEA"/i.test(par), centro: /<w:jc w:val="center"\/>/.test(par),
    };
  }).filter((b) => b.texto.trim().length > 0);
  const cab = Object.keys(zip.files).filter((f) => /^word\/header\d*\.xml$/.test(f)).map((f) => textoDoXml(zip.file(f)!.asText()).join(" ")).join(" ").trim();
  return { blocos, cabecalho: cab };
}
