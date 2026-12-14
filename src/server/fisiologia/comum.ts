import "server-only";
import type { PoolClient } from "pg";
import { query } from "../db";
import type { Usuario } from "../auth";
import { permite } from "@/lib/permissoes";
import { hojeBR } from "@/lib/periodo";
import { buildResolver, normName } from "@/lib/fisiologia/nomes";
import { atletasVisiveis, minhasEquipes } from "../futebol/elenco";

export class ErroFis extends Error {}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const hoje = () => hojeBR().iso;
export type AcaoSaude = "clinico" | "disponibilidade" | "fisiologia" | "importar" | "bem_estar_ver" | "bem_estar" | "maturacao" | "materiais";
export const podeFis = (u: Usuario, a: AcaoSaude) => permite(u.perfil, "sau.saude", a);
export function exigirFis(u: Usuario, a: AcaoSaude, msg?: string) {
  if (!podeFis(u, a)) throw new ErroFis(msg ?? "Seu perfil não tem acesso a esta ação da Fisiologia.");
}

export async function historicoFis(c: PoolClient, u: Usuario, alvo: string, id: string, acao: string, detalhes: object = {}) {
  await c.query("INSERT INTO fis_historico (alvo_tipo, alvo_id, acao, detalhes, usuario_id) VALUES ($1,$2,$3,$4,$5)", [alvo, id, acao, JSON.stringify(detalhes), u.id]);
  await c.query("INSERT INTO auditoria (usuario_id, acao, alvo, detalhes) VALUES ($1,$2,$3,$4)", [u.id, `fisiologia.${alvo}.${acao}`, id, JSON.stringify(detalhes)]);
}

export type EquipeF = { id: string; nome: string; tipo: string; idade_maxima: number | null };
/**
 * Equipes que o usuário enxerga na Fisiologia. A comissão técnica, só as equipes em que está (regra do Futebol);
 * fisiologia, saúde, executivo, presidência e administrador, todas.
 */
export async function equipesFis(u: Usuario): Promise<EquipeF[]> {
  exigirFis(u, "fisiologia");
  const restrito = (await atletasVisiveis(u)) !== null;
  if (restrito) return (await minhasEquipes(u)).map((e) => ({ id: e.id, nome: e.nome, tipo: e.tipo, idade_maxima: e.idade_maxima }));
  return query<EquipeF>("SELECT id, nome, tipo, idade_maxima FROM fut_equipes WHERE ativa ORDER BY ordem, nome");
}
/** Atletas que o usuário pode ver na Fisiologia (null = todos). */
export const atletasFis = (u: Usuario) => atletasVisiveis(u);
export async function exigirAtleta(u: Usuario, id: number) {
  const v = await atletasFis(u);
  if (!Number.isInteger(id) || id <= 0 || (v && !v.includes(id))) throw new ErroFis("Atleta não encontrado.");
  const a = (await query<{ id: number; nome: string; posicao: string | null; data_nascimento: string | null; equipe: string | null; equipe_tipo: string | null }>(
    `SELECT s.id, s.nome, s.posicao, s.data_nascimento::text data_nascimento, e.nome equipe, e.tipo equipe_tipo
     FROM squad s LEFT JOIN fut_vinculos v ON v.atleta_id = s.id AND v.fim IS NULL LEFT JOIN fut_equipes e ON e.id = v.equipe_id WHERE s.id = $1`, [id]))[0];
  if (!a) throw new ErroFis("Atleta não encontrado.");
  return a;
}

export type Sugestao = { atleta_id: number | null; como: "apelido" | "nome" | "aproximado" | null };
/**
 * Liga nomes de fontes externas ao cadastro: primeiro os nomes já vinculados antes (fis_aliases), depois o nome
 * igual ao do elenco (sem acento e sem caixa) quando é único, e por fim a aproximação do motor do Guarani
 * (nameMatch). O que não casar fica para a pessoa escolher na prévia.
 */
export async function sugerirAtletas(nomes: string[]): Promise<Map<string, Sugestao>> {
  const [elenco, aliases] = await Promise.all([
    query<{ id: number; nome: string }>("SELECT id, nome FROM squad WHERE COALESCE(ativo, true) ORDER BY id"),
    query<{ nome_norm: string; atleta_id: number }>("SELECT nome_norm, atleta_id FROM fis_aliases"),
  ]);
  const al = new Map(aliases.map((a) => [a.nome_norm, a.atleta_id]));
  const porNome = new Map<string, number[]>();
  for (const a of elenco) porNome.set(normName(a.nome), [...(porNome.get(normName(a.nome)) ?? []), a.id]);
  const unicos = elenco.filter((a) => porNome.get(normName(a.nome))!.length === 1);
  const r = buildResolver(unicos.map((a) => a.nome));
  const idDoRaw = new Map(unicos.map((a) => [a.nome, a.id]));
  const out = new Map<string, Sugestao>();
  for (const n of nomes) {
    const k = normName(n);
    if (al.has(k)) { out.set(n, { atleta_id: al.get(k)!, como: "apelido" }); continue; }
    const ex = porNome.get(k);
    if (ex?.length === 1) { out.set(n, { atleta_id: ex[0], como: "nome" }); continue; }
    if (ex && ex.length > 1) { out.set(n, { atleta_id: null, como: null }); continue; }
    const raw = r.resolve(n);
    out.set(n, raw ? { atleta_id: idDoRaw.get(raw)!, como: "aproximado" } : { atleta_id: null, como: null });
  }
  return out;
}

/** Grava o vínculo nome da fonte -> atleta, para a próxima importação reconhecer sozinha. */
export async function guardarApelido(c: PoolClient, u: Usuario, nome: string, atletaId: number, fonte: "gps" | "bem_estar") {
  const k = normName(nome).slice(0, 160);
  if (!k) return;
  await c.query(
    `INSERT INTO fis_aliases (nome_norm, atleta_id, fonte, criado_por) VALUES ($1,$2,$3,$4)
     ON CONFLICT (nome_norm) DO UPDATE SET atleta_id = EXCLUDED.atleta_id, criado_por = EXCLUDED.criado_por, criado_em = now()`, [k, atletaId, fonte, u.id]);
}

export async function elencoAtivo(u: Usuario) {
  const v = await atletasFis(u);
  return query<{ id: number; nome: string; equipe: string | null }>(
    `SELECT s.id, s.nome, e.nome equipe FROM squad s LEFT JOIN fut_vinculos vv ON vv.atleta_id = s.id AND vv.fim IS NULL LEFT JOIN fut_equipes e ON e.id = vv.equipe_id
     WHERE COALESCE(s.ativo, true) ${v ? "AND s.id = ANY($1::int[])" : ""} ORDER BY s.nome`, v ? [v] : []);
}
