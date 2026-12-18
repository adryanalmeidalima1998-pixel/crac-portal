import "server-only";
import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { z } from "zod";
import type { PoolClient } from "pg";
import { transaction, query } from "../db";
import { documentoValido, inscricao, aviso, estados } from "@/lib/fornecedores";
import { ErroFornecedor, hoje } from "./regras";
export const hash = (d: string | Buffer) =>
  createHash("sha256").update(d).digest("hex");
export function configurado() {
  return (
    z.string().uuid().safeParse(process.env.FORNECA_ENTIDADE).success &&
    /^[a-f0-9]{64}$/i.test(process.env.FORNECA_CHAVE ?? "") &&
    !!process.env.FORNECA_PRIVACIDADE?.trim()
  );
}
function chave() {
  if (!/^[a-f0-9]{64}$/i.test(process.env.FORNECA_CHAVE ?? ""))
    throw new ErroFornecedor("Canal privado indisponível.");
  return Buffer.from(process.env.FORNECA_CHAVE!, "hex");
}
function proteger(d: Buffer, aad: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", chave(), iv);
  c.setAAD(Buffer.from(aad));
  const b = Buffer.concat([c.update(d), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), b]);
}
export function abrir(b: Buffer, aad: string) {
  const c = createDecipheriv("aes-256-gcm", chave(), b.subarray(0, 12));
  c.setAAD(Buffer.from(aad));
  c.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([c.update(b.subarray(28)), c.final()]);
}
async function limitar(k: string, n: number) {
  const [x] = await query<{ tentativas: number }>(
    `INSERT INTO forn_limites AS l VALUES($1,date_trunc('hour',now()),1) ON CONFLICT(chave) DO UPDATE SET janela=excluded.janela,tentativas=CASE WHEN l.janela<excluded.janela THEN 1 ELSE l.tentativas+1 END RETURNING tentativas`,
    [hash(k)],
  );
  if (x.tentativas > n)
    throw new ErroFornecedor(
      "Limite temporário atingido. Tente novamente na próxima hora.",
    );
}
export async function arquivo(
  c: PoolClient,
  id: string,
  f: FormDataEntryValue | null,
  autor: string | null,
) {
  if (!(f instanceof File) || !f.size) return null;
  if (f.size > 3 * 1024 * 1024)
    throw new ErroFornecedor("Limite de 3 MB por arquivo.");
  const b = Buffer.from(await f.arrayBuffer()),
    mime =
      b.subarray(0, 5).toString() === "%PDF-"
        ? "application/pdf"
        : b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
          ? "image/png"
          : b.subarray(0, 3).toString("hex") === "ffd8ff"
            ? "image/jpeg"
            : null;
  if (!mime || mime !== f.type)
    throw new ErroFornecedor("Use PDF, PNG ou JPEG válido.");
  const h = hash(b);
  return (
    await c.query(
      `INSERT INTO forn_arquivos(protocolo_id,conteudo,mime,hash,autor) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(protocolo_id,hash) DO UPDATE SET hash=excluded.hash RETURNING id`,
      [id, proteger(b, id + h), mime, h, autor],
    )
  ).rows[0].id;
}
export type Retorno = {
  erro?: string;
  segredo?: string;
  estado?: string;
  confirmado?: boolean;
  aviso?: string;
  banco?: boolean;
};
export async function executarPublico(
  f: FormData,
  ip: string,
): Promise<Retorno> {
  if (!configurado()) throw new ErroFornecedor("Canal indisponível.");
  const entidade = process.env.FORNECA_ENTIDADE;
  await limitar("geral", 1500);
  await limitar("ip:" + ip, ip === "local" ? 250 : 50);
  if (f.get("site")) throw new ErroFornecedor("Não foi possível registrar.");
  if (f.get("op") === "novo") {
    const r = inscricao.safeParse(Object.fromEntries(f));
    if (!r.success)
      throw new ErroFornecedor(
        "Confira os campos obrigatórios, telefone, e-mail e aviso.",
      );
    const { nome, fantasia, documento, cidade, email, telefone, ...perfil } =
      r.data;
    if (!documentoValido(documento, process.env.FORNECA_PF === "sim"))
      throw new ErroFornecedor(
        "Confira o documento e os dígitos verificadores.",
      );
    await limitar("email:" + email, 4);
    await limitar("doc:" + documento, 5);
    const segredo = randomBytes(32).toString("hex");
    const x = await query(
      `INSERT INTO forn_protocolos(entidade_id,nome,fantasia,documento,email,telefone,cidade,perfil,segredo_hash,aviso)
 SELECT id,$2,$3,$4,$5,$6,$7,$8,$9,$10 FROM entidades WHERE id=$1 AND ativa RETURNING id`,
      [
        entidade,
        nome,
        fantasia || null,
        documento,
        email,
        telefone,
        cidade,
        perfil,
        hash(segredo),
        aviso,
      ],
    );
    if (!x.length) throw new ErroFornecedor("Canal indisponível.");
    return {
      segredo,
      estado: "Recebido",
      aviso:
        "Guarde este código privado. A equipe validará o contato antes de liberar anexos.",
    };
  }
  const segredo = String(f.get("segredo") ?? "").trim();
  return transaction(async (c) => {
    const p = (
      await c.query(
        `SELECT f.id,f.estado,f.contato_em,f.banco_hash,f.validade::text ate FROM forn_protocolos f JOIN entidades e ON e.id=f.entidade_id WHERE f.segredo_hash=$1 AND e.id=$2 AND e.ativa FOR UPDATE OF f`,
        [hash(segredo), entidade],
      )
    ).rows[0];
    if (!p) throw new ErroFornecedor("Protocolo não localizado.");
    const aberto =
      !!p.contato_em && ["recebido", "analise", "pendencia"].includes(p.estado);
    let aviso;
    if (f.get("op") === "anexar") {
      if (!aberto) throw new ErroFornecedor("Envio indisponível nesta fase.");
      if (
        (
          await c.query(
            "SELECT id FROM forn_arquivos WHERE protocolo_id=$1 AND autor IS NULL",
            [p.id],
          )
        ).rows.length >= 12
      )
        throw new ErroFornecedor("Limite de anexos atingido.");
      const arq = await arquivo(c, p.id, f.get("arquivo"), null),
        b = String(f.get("banco") ?? "").trim();
      if (!arq && !b)
        throw new ErroFornecedor("Selecione um documento ou informe a conta.");
      if (b) {
        if (p.banco_hash || b.length < 10 || b.length > 400)
          throw new ErroFornecedor(
            "Confira os dados. Para alterar a conta, abra novo protocolo.",
          );
        await c.query(
          "UPDATE forn_protocolos SET banco=$2,banco_hash=$3 WHERE id=$1",
          [p.id, proteger(Buffer.from(b), p.id + "banco"), hash(b)],
        );
        p.banco_hash = hash(b);
      }
      aviso = "Informação recebida para conferência.";
    }
    return {
      segredo,
      estado:
        p.estado === "habilitado" && p.ate < hoje()
          ? "Expirado"
          : estados[p.estado as keyof typeof estados],
      confirmado: aberto,
      banco: !!p.banco_hash,
      aviso,
    };
  });
}
