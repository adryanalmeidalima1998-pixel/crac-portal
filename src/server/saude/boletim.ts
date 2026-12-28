import "server-only";
import { cache } from "react";
import type { Usuario } from "../auth";
import { query } from "../db";
import { permite } from "@/lib/permissoes";
import { cruzarBoletim, lerBoletim, type Registro } from "@/lib/saude/boletim";

const LIMITE = 512 * 1024;
export async function lerOrigem(valor: string) {
  let url = new URL(valor);
  if (url.origin !== "https://docs.google.com" || !/^\/spreadsheets\/d\/[\w-]+\/export$/.test(url.pathname) ||
    url.searchParams.get("format") !== "csv" || url.searchParams.get("gid") !== "0" ||
    url.username || url.password || url.hash || [...url.searchParams].length !== 2) throw new Error("Origem inválida");
  const signal = AbortSignal.timeout(12000);
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { cache: "no-store", redirect: "manual", credentials: "omit", signal });
    if ([301,302,303,307,308].includes(r.status)) {
      await r.body?.cancel();
      url = new URL(r.headers.get("location") ?? "", url);
      if (url.protocol !== "https:" || url.port || url.username || url.password ||
        !/^[\w-]+-sheets\.googleusercontent\.com$/.test(url.hostname)) throw new Error("Destino inválido");
      continue;
    }
    if (!r.ok || !r.body || Number(r.headers.get("content-length")) > LIMITE ||
        !/^text\/csv\b/i.test(r.headers.get("content-type") ?? "")) {
      await r.body?.cancel();
      throw new Error("CSV indisponível");
    }
    const leitor = r.body.getReader();
    const dec = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0, texto = "";
    try {
      for (;;) {
        const { value, done } = await leitor.read();
        if (done) return lerBoletim(texto + dec.decode());
        bytes += value.byteLength;
        if (bytes > LIMITE) throw new Error("Arquivo muito grande");
        texto += dec.decode(value, { stream: true });
      }
    } finally { await leitor.cancel().catch(() => {}); }
  }
  throw new Error("Redirecionamento excessivo");
}

// Memória da instância, sem persistir dados clínicos em cache público, logs ou banco.
type Leitura = { registros: Registro[]; consultado: number };
let anterior: Leitura | null = null;
let tentativa = 0;
let emCurso: Promise<Leitura | null> | null = null;
const consultar = cache(async () => {
  const url = process.env.CRAC_FISIOTERAPIA_CSV;
  if (!url) return null;
  if (!emCurso && Date.now() - tentativa >= 60000) {
    tentativa = Date.now();
    emCurso = lerOrigem(url).then(registros => anterior = { registros, consultado: Date.now() })
      .catch(() => null).finally(() => { emCurso = null; });
  }
  if (emCurso) await emCurso;
  if (!anterior || Date.now() - anterior.consultado > 15 * 60000) return null;
  return { ...anterior, falha: anterior.consultado < tentativa };
});

export async function boletim(u: Usuario, equipe?: string | null) {
  if (!process.env.CRAC_FISIOTERAPIA_CSV || u.trocar_senha ||
    (!permite(u.perfil, "sau.saude", "disponibilidade") && u.perfil !== "fisioterapia")) return null;
  // Escopo verificado antes de ler a origem, inclusive nos atalhos da Presidência.
  const elenco = await query<{id: number; nome: string; posicao: string | null}>(`
    SELECT DISTINCT s.id, s.nome, s.posicao FROM squad s
    JOIN fut_vinculos v ON v.atleta_id=s.id AND v.fim IS NULL
    JOIN fut_equipes q ON q.id=v.equipe_id AND q.ativa AND q.codigo='PRO' AND q.tipo='profissional'
    JOIN entidades e ON e.id=q.entidade_id AND e.ativa AND e.nome_curto='CRAC'
    JOIN usuarios u ON u.id=$1 AND u.ativo AND NOT u.trocar_senha AND u.perfil=$2
    WHERE COALESCE(s.ativo,true) AND ($3::text IS NULL OR q.id::text=$3)
      AND (u.perfil='admin' OR EXISTS (SELECT 1 FROM usuario_entidades x WHERE x.usuario_id=u.id AND x.entidade_id=e.id))
      AND (u.perfil<>'comissao' OR EXISTS (SELECT 1 FROM fut_comissao c WHERE c.usuario_id=u.id AND c.equipe_id=q.id))
      AND (u.perfil<>'fisioterapia' OR EXISTS (SELECT 1 FROM dm_equipes_autorizadas a WHERE a.usuario=u.id AND a.equipe=q.id))
    ORDER BY s.nome`, [u.id, u.perfil, equipe ?? null]);
  if (!elenco.length) return null;
  const leitura = await consultar();
  if (!leitura) return { erro: true as const };
  const dados = cruzarBoletim(leitura.registros, elenco, permite(u.perfil, "sau.saude", "clinico"));
  const datas = leitura.registros.map(r => r.atualizado).sort();
  const formatar = (s: string) => s.slice(0,10).split("-").reverse().join("/") + (s.length > 10 ? " às " + s.slice(11,16) : "");
  return { ...dados, erro: false as const, falha: leitura.falha,
    consulta: new Date(leitura.consultado).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    de: datas[0].slice(0,10), atualizado: [...new Set([formatar(datas[0]),formatar(datas[datas.length-1])])].join(" a "),
    acompanhados: dados.atletas.filter(a => a.estado === "acompanhamento" || a.estado === "restrito").length,
    disponiveis: dados.atletas.filter(a => a.estado === "disponivel").length };
}
