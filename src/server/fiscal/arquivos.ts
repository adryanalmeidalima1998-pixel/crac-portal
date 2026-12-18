import "server-only";
import { SaxesParser } from "saxes";
import {
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { one, transaction } from "../db";
import { permite } from "@/lib/permissoes";
export class Falha extends Error {}
export function exigir(ok: unknown, m: string): asserts ok {
  if (!ok) throw new Falha(m);
}
export const fiscal = (u: Usuario) =>
  ["admin", "financeiro"].includes(u.perfil);
export function lerXML(b: Buffer) {
  const campos: Record<string, string[]> = Object.create(null);
  let caminho: string[] = [],
    textos: string[] = [],
    n = 0;
  try {
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(b);
    exigir(
      !/<!\s*(DOCTYPE|ENTITY)|<\?xml-stylesheet/i.test(raw),
      "XML inseguro.",
    );
    const parser = new SaxesParser({ xmlns: true });
    parser.on("doctype", () => {
      throw new Falha("DTD não permitida.");
    });
    parser.on("opentag", (tag) => {
      exigir(
        ++n <= 35000 && caminho.length < 60,
        "XML excessivamente complexo.",
      );
      caminho.push(tag.local);
      textos.push("");
      const k = tag.attributes.Id?.value;
      if (k && /^NFe\d{44}$/.test(k)) campos.chNFe = [k.slice(3)];
    });
    const guardar = (s: string) => {
      if (textos.length) textos[textos.length - 1] += s;
    };
    parser.on("text", guardar);
    parser.on("cdata", guardar);
    parser.on("closetag", () => {
      const v = textos.pop()?.trim(),
        p = caminho.slice(-3).join("/");
      if (v) (campos[p] ??= []).push(v.slice(0, 1200));
      caminho.pop();
    });
    parser.write(raw).close();
  } catch {
    throw new Falha(
      "XML inválido, excessivo ou com DTD/entidades. Use o XML fiscal original em UTF-8.",
    );
  }
  const valores = (re: RegExp) =>
    Object.entries(campos)
      .filter(([k]) => re.test(k))
      .flatMap(([, v]) => v);
  const ambiguos: string[] = [];
  const campo = (nome: string, re: RegExp) => {
    const xs = [...new Set(valores(re))];
    if (xs.length > 1) ambiguos.push(nome);
    return xs[0] ?? null;
  };
  const get = (r: RegExp) => campo(r.source, r);
  const quantidades = valores(/\/prod\/qCom$/),
    precos = valores(/\/prod\/vUnCom$/),
    totais = valores(/\/prod\/vProd$/);
  const emissoes = valores(/\/ide\/dhEmi$/);
  const itens = valores(/\/prod\/xProd$/);
  return {
    tipo: "xml",
    instante: emissoes[0] ?? null,
    emitente: campo(
      "emissor",
      /(emit|prest|PrestadorServico|Prestador|prestador)\/(CNPJ|CPF)$|Prestador\/CpfCnpj\/Cnpj$/,
    ),
    tomador: campo(
      "destinatário",
      /(dest|toma|tomador|Tomador)\/(CNPJ|CPF)$|Tomador\/CpfCnpj\/Cnpj$/,
    ),
    numero: campo("número", /\/(nNF|nNFSe|InfNfse\/Numero)$/),
    serie: get(/\/(ide|infDPS)\/serie$/),
    chave: campo("chave", /(^|\/)chNFe$/),
    codigo: get(/\/(cVerif|CodigoVerificacao)$/),
    emissao: get(
      /\/(ide\/dhEmi|ide\/dEmi|infNFSe\/dhEmi|InfNfse\/DataEmissao)$/,
    )?.slice(0, 10),
    competencia: get(/\/(dCompet|Competencia)$/),
    descricao: get(/\/(xDescServ|Discriminacao)$/),
    itens: itens.map((descricao, i) => ({
      descricao,
      qtd: quantidades[i],
      unitario: precos[i],
      total: totais[i],
    })),
    bruto: get(/\/(ICMSTot\/vProd|vServPrest\/vServ|ValorServicos)$/),
    desconto: get(/\/(ICMSTot\/vDesc|DescontoIncondicionado)$/),
    total: get(/\/ICMSTot\/vNF$/),
    liquido: get(/\/(vLiq|ValorLiquidoNfse)$/),
    tributos: Object.fromEntries(
      Object.entries(campos).filter(([k]) =>
        /retTrib\/|\/(vISSQN|vTotalRet|ValorIss|ValorInss|ValorIr|vTotTrib)$/.test(
          k,
        ),
      ),
    ),
    municipio: get(/\/(cMunFG|cLocEmi|CodigoMunicipio)$/),
    vencimentos: valores(/\/dVenc$/),
    pedidos: valores(/\/(xPed|NumeroContrato)$/),
    cancelada: valores(/\/(cStat|tpEvento|Status|xEvento)$/).some((x) =>
      /^(101|151|155|110111|2)$|cancel/i.test(x),
    ),
    ambiguos,
  };
}
export function formato(mime: string, b: Buffer) {
  exigir(
    b.length > 0 && b.length <= 3 * 1024 * 1024,
    "Envie até 3 MiB por arquivo.",
  );
  const s = b.toString("latin1");
  if (
    mime === "message/rfc822" &&
    /^From: .+/im.test(s) &&
    /^Date: .+/im.test(s) &&
    /^Subject: .+/im.test(s)
  )
    return "eml";
  if (
    mime === "application/pdf" &&
    s.startsWith("%PDF-") &&
    s.slice(-1024).includes("%%EOF") &&
    !/\/(JavaScript|JS|OpenAction|Launch|EmbeddedFile|RichMedia|Encrypt)\b/i.test(
      s,
    )
  )
    return "pdf";
  if (
    mime === "image/png" &&
    b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    s.slice(-8, -4) === "IEND"
  )
    return "png";
  if (
    mime === "image/jpeg" &&
    b.subarray(0, 3).toString("hex") === "ffd8ff" &&
    b.subarray(-2).toString("hex") === "ffd9"
  )
    return "jpg";
  if (
    ["text/xml", "application/xml"].includes(mime) &&
    /^\s*</.test(b.toString("utf8", 0, 128))
  )
    return "xml";
  throw new Falha(
    "Assinatura incompatível. Use PDF sem conteúdo ativo, XML, PNG ou JPEG.",
  );
}
const run = promisify(execFile);
export async function processar(b: Buffer, ext: string, ocr: boolean) {
  const dir = await mkdtemp(join(tmpdir(), "crac-"));
  try {
    const path = join(dir, "entrada." + ext);
    await writeFile(path, b, { mode: 0o600 });
    try {
      await run("clamscan", ["--no-summary", "--alert-exceeds-max=yes", path], {
        timeout: 20000,
      });
    } catch {
      throw new Falha(
        "O antivírus não liberou o arquivo. Verifique o serviço local e o original.",
      );
    }
    if (ext === "xml") return lerXML(b);
    if (!ocr || process.env.FISCAL_OCR !== "local") return null;
    try {
      let foto = path;
      if (ext === "pdf") {
        await run(
          "pdftoppm",
          ["-scale-to", "2000", "-singlefile", "-png", path, join(dir, "p")],
          { timeout: 8000 },
        );
        foto = join(dir, "p.png");
      }
      const { stdout } = await run(
        "tesseract",
        [foto, "stdout", "-l", "por", "tsv"],
        { timeout: 15000, maxBuffer: 500000 },
      );
      const palavras = stdout
        .split("\n")
        .slice(1)
        .map((x) => x.split("\t"))
        .filter((a) => a[11]?.trim());
      return {
        tipo: "ocr",
        pagina: 1,
        campos: palavras
          .map((a, i) => ({
            rotulo: a[11],
            valor: palavras[i + 1]?.[11],
            confianca: Math.min(+a[10], +(palavras[i + 1]?.[10] ?? 0)),
          }))
          .filter((x) =>
            /CNPJ|CPF|número|emissão|total|líquido|valor|vencimento|série|município/i.test(
              x.rotulo,
            ),
          ),
        texto: palavras
          .map((a) => a[11])
          .join(" ")
          .slice(0, 5000),
      };
    } catch {
      return { tipo: "ocr", erro: "OCR indisponível. Faça a leitura manual." };
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
function chave() {
  const hex = process.env.DOCUMENTOS_CHAVE ?? "";
  exigir(/^[0-9a-f]{64}$/i.test(hex), "Configure a chave privada do dossiê.");
  return Buffer.from(hex, "hex");
}
export function cifrar(b: Buffer, hash: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", chave(), iv);
  c.setAAD(Buffer.from(hash));
  return Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()]);
}
function assinatura(id: string, u: string, e: number) {
  return createHmac("sha256", chave())
    .update("dossie/" + id + "/" + u + "/" + e)
    .digest("hex");
}
export function urlPrivada(id: string, u: string) {
  const e = Date.now() + 300000;
  return "/api/dossie?id=" + id + "&e=" + e + "&s=" + assinatura(id, u, e);
}
export async function baixar(u: Usuario, a: URLSearchParams) {
  const id = a.get("id") ?? "",
    e = Number(a.get("e")),
    s = a.get("s") ?? "";
  exigir(
    e > Date.now() &&
      /^[a-f0-9]{64}$/.test(s) &&
      timingSafeEqual(Buffer.from(s), Buffer.from(assinatura(id, u.id, e))),
    "Link inválido.",
  );
  const r = await one(
    `SELECT a.* FROM fin_dossie a LEFT JOIN cmp_pedidos p ON p.id=a.pedido_id LEFT JOIN fin_documentos_fiscais d ON d.id=a.documento_id WHERE a.id=$1 AND coalesce(p.entidade_id,d.entidade_id)=ANY($2::uuid[])`,
    [id, await idsEntidades(u)],
  );
  exigir(
    r &&
      (r.documento_id
        ? fiscal(u)
        : permite(u.perfil, "cmp.pedidos", "ver_todas") ||
          !!(await one(
            "SELECT 1 FROM cmp_pedidos WHERE id=$1 AND regra->>'tesoureiro'=$2",
            [r.pedido_id, u.id],
          ))),
    "Sem acesso.",
  );
  const b = r.original,
    dec = createDecipheriv("aes-256-gcm", chave(), b.subarray(0, 12));
  dec.setAAD(Buffer.from(r.hash));
  dec.setAuthTag(b.subarray(-16));
  return new Response(
    new Uint8Array(
      Buffer.concat([dec.update(b.subarray(12, -16)), dec.final()]),
    ),
    {
      headers: {
        "Content-Disposition":
          "attachment; filename*=UTF-8''" + encodeURIComponent(r.nome),
        "Content-Type": r.mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    },
  );
}
export async function anexar(
  u: Usuario,
  id: string,
  uso: string,
  f: File,
  ocr: boolean,
) {
  const compra = uso.startsWith("cotacao:") || uso === "excecao";
  exigir(
    compra
      ? permite(u.perfil, "cmp.pedidos", "incluir")
      : fiscal(u) &&
          ["original", "copia", "guia", "comprovante", "regularidade"].includes(
            uso,
          ),
    "Acesso restrito.",
  );
  const ents = await idsEntidades(u);
  const sql = compra
    ? "SELECT id FROM cmp_pedidos WHERE id=$1 AND entidade_id=ANY($2::uuid[]) AND status IN('rascunho','devolvido')"
    : "SELECT id FROM fin_documentos_fiscais WHERE id=$1 AND entidade_id=ANY($2::uuid[]) AND (estado='pendente' OR ($3 AND estado IN ('conferido','fechado')))";
  const params = compra
    ? [id, ents]
    : [id, ents, ["guia", "regularidade", "comprovante"].includes(uso)];
  exigir(await one(sql, params), "Registro indisponível.");
  exigir(f instanceof File && f.size <= 3145728, "Limite de 3 MiB.");
  const b = Buffer.from(await f.arrayBuffer()),
    ext = formato(f.type, b),
    hash = createHash("sha256").update(b).digest("hex");
  exigir(
    ext !== "eml" || compra,
    "E-mail aceito apenas como evidência de compra.",
  );
  const extracao = await processar(b, ext, ocr && !compra);
  await transaction(async (c) => {
    exigir(
      (await c.query(sql + " FOR UPDATE", params)).rowCount,
      "Estado alterado.",
    );
    if (uso === "original") {
      const anterior = (
        await c.query(
          "SELECT documento_id FROM fin_dossie WHERE hash=$1 AND finalidade='original'",
          [hash],
        )
      ).rows[0];
      if (anterior?.documento_id === id) return;
      exigir(
        !anterior,
        "Arquivo fiscal duplicado. Consulte o protocolo existente.",
      );
    }
    await c.query(
      "INSERT INTO fin_dossie(pedido_id,documento_id,finalidade,mime,nome,hash,original,extracao,usuario_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        compra ? id : null,
        compra ? null : id,
        uso,
        f.type,
        f.name.slice(0, 150),
        hash,
        cifrar(b, hash),
        extracao,
        u.id,
      ],
    );
  });
}

export async function checarAnexoRequisicao(b: Buffer, mime: string) {
  const cab = b.toString("ascii", 0, 12);
  let ext: string;
  if (mime === "image/webp" && cab.startsWith("RIFF") && cab.endsWith("WEBP"))
    ext = "webp";
  else if (
    b.subarray(0, 4).toString("hex") === "504b0304" &&
    b.includes(Buffer.from("[Content_Types].xml")) &&
    ((mime.endsWith("spreadsheetml.sheet") &&
      b.includes(Buffer.from("xl/workbook.xml"))) ||
      (mime.endsWith("wordprocessingml.document") &&
        b.includes(Buffer.from("word/document.xml"))))
  )
    ext = "zip";
  else ext = formato(mime, b);
  await processar(b, ext, false);
  return createHash("sha256").update(b).digest("hex");
}
export function assinarRequisicao(id: string, u: string) {
  const e = Date.now() + 300000;
  if (!process.env.DOCUMENTOS_CHAVE) return "?indisponivel";
  return "?e=" + e + "&s=" + assinatura("req/" + id, u, e);
}
export function validarLinkAnexo(a: URLSearchParams, id: string, u: string) {
  const e = Number(a.get("e")),
    s = a.get("s") ?? "";
  return (
    e > Date.now() &&
    /^[0-9a-f]{64}$/.test(s) &&
    timingSafeEqual(Buffer.from(s), Buffer.from(assinatura("req/" + id, u, e)))
  );
}
