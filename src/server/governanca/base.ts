export { cifrar as cifrarImagem } from "../fiscal/arquivos";
import "server-only";
import {
  createHash,
  createDecipheriv,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { query, one } from "../db";
import type { PoolClient } from "pg";
import type { Usuario } from "../auth";
import { idsEntidades } from "../entidades";
import { verifyPassword } from "@/lib/password";
import { exigir, cifrar, formato, processar } from "../fiscal/arquivos";
import { hojeBR } from "@/lib/periodo";
export { exigir };
export type C = PoolClient;
export type U = Usuario;
export const hoje = () => hojeBR().iso;
export const cent = (v: string | number) => Math.round(Number(v) * 100);
export const sha = (s: Buffer | string) =>
  createHash("sha256").update(s).digest("hex");
export async function acesso(u: U, e: string, perfis: string[]) {
  exigir(
    !u.trocar_senha &&
      perfis.includes(u.perfil) &&
      (await idsEntidades(u)).includes(e),
    "Sem permissão para esta operação e entidade.",
  );
}
export async function evento(
  c: C,
  u: U,
  e: string,
  area: string,
  id: string,
  acao: string,
  dados: object = {},
) {
  await c.query(
    "INSERT INTO gov_eventos(entidade,area,alvo,acao,autor,dados) VALUES($1,$2,$3,$4,$5,$6)",
    [e, area, id, acao, u.id, dados],
  );
}
export function abrir(b: Buffer, hash: string) {
  const key = Buffer.from(process.env.DOCUMENTOS_CHAVE ?? "", "hex");
  const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAAD(Buffer.from(hash));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]);
}
export function codigo(secret: string, passo: number) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(passo));
  const h = createHmac("sha1", Buffer.from(secret, "hex")).update(b).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1000000).padStart(
    6,
    "0",
  );
}
export async function reforcar(u: U, senha: string, otp: string) {
  const p = Math.floor(Date.now() / 30000);
  const t = await one(
    "INSERT INTO gov_tentativas VALUES($1,$2,1) ON CONFLICT(usuario,janela) DO UPDATE SET n=gov_tentativas.n+1 RETURNING n",
    [u.id, Math.floor(p / 10)],
  );
  exigir(
    t && t.n <= 5,
    "Muitas tentativas. Aguarde a próxima janela de cinco minutos.",
  );
  const key = JSON.parse(process.env.CRAC_TOTP || "{}")[u.id];
  const a = await one(
    "SELECT senha_hash FROM usuarios WHERE id=$1 AND ativo AND NOT trocar_senha",
    [u.id],
  );
  exigir(
    a &&
      /^[0-9a-f]{40,128}$/i.test(key ?? "") &&
      senha &&
      /^\d{6}$/.test(otp) &&
      (await verifyPassword(senha, a.senha_hash)) &&
      timingSafeEqual(Buffer.from(otp), Buffer.from(codigo(key, p))),
    "Confirme senha e código do autenticador cadastrado.",
  );
  exigir(
    (
      await query(
        "INSERT INTO gov_fatores VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING passo",
        [u.id, p],
      )
    ).length,
    "Código usado. Aguarde o próximo.",
  );
}
export async function arquivo(
  c: C,
  u: U,
  e: string,
  area: string,
  finalidade: string,
  f: File,
) {
  exigir(
    f instanceof File && f.size > 0 && f.size <= 3145728,
    "Anexe um arquivo de até 3 MiB.",
  );
  const b = Buffer.from(await f.arrayBuffer()),
    ext = formato(f.type, b),
    hash = sha(b);
  exigir(["pdf", "jpg", "png", "xml"].includes(ext), "Formato incompatível.");
  await processar(b, ext, false);
  if (finalidade === "despesa")
    exigir(
      !(
        await c.query(
          "SELECT 1 FROM fin_dossie WHERE hash=$1 AND finalidade='original'",
          [hash],
        )
      ).rowCount,
      "Documento fiscal já utilizado.",
    );
  return (
    await c.query(
      "INSERT INTO gov_arquivos(entidade,autor,area,finalidade,nome,mime,hash,conteudo) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
      [
        e,
        u.id,
        area,
        finalidade,
        f.name.slice(0, 180),
        f.type,
        hash,
        cifrar(b, hash),
      ],
    )
  ).rows[0].id as string;
}
function sinal(id: string, u: string, exp: number) {
  if (!/^[0-9a-f]{64}$/i.test(process.env.DOCUMENTOS_CHAVE ?? ""))
    return "indisponivel";
  return createHmac(
    "sha256",
    Buffer.from(process.env.DOCUMENTOS_CHAVE ?? "", "hex"),
  )
    .update("cofre/" + id + "/" + u + "/" + exp)
    .digest("hex");
}
export function link(id: string, u: U) {
  const exp = Date.now() + 300000;
  return "/api/cofre?id=" + id + "&e=" + exp + "&s=" + sinal(id, u.id, exp);
}
export async function ler(u: U, p: URLSearchParams) {
  const id = p.get("id") ?? "",
    e = Number(p.get("e"));
  exigir(
    /^[0-9a-f]{64}$/i.test(process.env.DOCUMENTOS_CHAVE ?? "") &&
      e > Date.now() &&
      p.get("s") === sinal(id, u.id, e),
    "Expirado",
  );
  const a = await one(
    "SELECT * FROM gov_arquivos WHERE id=$1 AND entidade=ANY($2::uuid[])",
    [id, await idsEntidades(u)],
  );
  exigir(
    a &&
      (a.autor === u.id || a.area.split(",").includes(u.perfil)) &&
      !u.trocar_senha,
    "Sem acesso",
  );
  await query(
    "INSERT INTO gov_eventos(entidade,area,alvo,acao,autor,dados) VALUES($1,'cofre',$2,'leitura',$3,'{}')",
    [a.entidade, id, u.id],
  );
  return new Response(new Uint8Array(abrir(a.conteudo, a.hash)), {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition":
        "attachment; filename*=UTF-8''" + encodeURIComponent(a.nome),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
