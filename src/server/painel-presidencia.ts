import { boletim } from "./saude/boletim";
import "server-only";
import { podeLegado } from "./finance/escopo-legado";
import type { Usuario } from "./auth";
import { query } from "./db";
import { idsEntidades } from "./entidades";
import { temporadaFinanceira } from "./finance/temporadas";
import { movimentos } from "./finance/gerencial";
import { resumoMeses } from "./folha/consultas";
import { painel as painelComercial } from "./comercial/crm";
import { painelCompras } from "./compras/gestao";
import { painelEstoque } from "./almoxarifado";
import { painelPropriedades } from "./patrimonio/imoveis";
import { listarCardapios } from "./nutricao/cardapios";
import { minhasEquipes, elenco } from "./futebol/elenco";
import { listarMontagens } from "./futebol/montagem";
import { disponibilidade } from "./saude/disponibilidade";
import { agenda } from "./futebol/programacao";
import { minhasPendencias } from "./pendencias";
import { resumoRH } from "./rh";
import { lotacaoUnidades } from "./alojamento";
import { resumoComunicacao } from "./comunicacao";
import { agendaDoInicio } from "./inicio";
import { hojeBR } from "@/lib/periodo";
import { addDias } from "@/lib/futebol/microciclo";
import { financeiroDoPainel, mesDoPainel, type Orcado } from "@/lib/painel-presidencia";

/** Falha por fonte: o restante da visão continua disponível. Erros nunca viram um zero contábil. */
async function fonte<T>(nome: string, obter: () => Promise<T>): Promise<T | null> {
  try { return await obter(); } catch (e) {
    console.error(`[presidencia] ${nome}`, e instanceof Error ? e.message : "erro de consulta");
    return null;
  }
}

export async function dadosPresidencia(u: Usuario, mesInput: unknown) {
  if (u.perfil !== "presidencia") throw new Error("Acesso exclusivo à presidência.");
  const [t, ents, todas] = await Promise.all([
    temporadaFinanceira(), idsEntidades(u), query<{ id: string; nome_curto: string }>("SELECT id, nome_curto FROM entidades"),
  ]);
  const mes = mesDoPainel(t.ano, mesInput, t.mesPadrao);
  const hoje = hojeBR().iso;
  const crac = todas.find((e) => e.nome_curto === "CRAC")?.id;
  // Folha, montagem e algumas rotinas são cadastros únicos do portal, ainda sem coluna de entidade.
  // Não consolidar esses cadastros globais quando o usuário só pode ver parte das entidades.
  const globais = !!crac && ents.includes(crac) && await podeLegado(u);
  const [fin, caixa, folha, pendencias, comercial, compras, estoque, propriedades, cardapios, futebol, montagem, programacao, juridico, rh, alojamento, comunicacao] = await Promise.all([
    fonte("financeiro", async () => {
      const [movs, orcados] = await Promise.all([movimentos(), query<Orcado>(
        "SELECT centro_custo_id, natureza_id, competencia::text, valor::float valor FROM fin_orcamento WHERE entidade_id=ANY($1::uuid[]) AND competencia BETWEEN $2::date AND $3::date",
        [ents, t.inicio, t.fim])]);
      return financeiroDoPainel(t.ano, mes, orcados, movs.filter((m) => !!m.entidade_id && ents.includes(m.entidade_id)), hoje);
    }),
    fonte("caixa", async () => (await query<{ contas: number; saldo: number | null }>(
      `SELECT COUNT(*)::int contas, SUM(c.saldo_inicial + COALESCE((SELECT SUM(CASE WHEN l.tipo='receita' THEN l.valor ELSE -l.valor END)
       FROM lancamentos l WHERE l.conta_id=c.id AND l.situacao='realizado' AND l.pagamento <= $2::date
       AND (c.data_saldo_inicial IS NULL OR l.pagamento >= c.data_saldo_inicial)),0))::float saldo
       FROM contas c WHERE c.ativo AND c.saldo_validado AND c.verificada_em IS NOT NULL AND c.entidade_id=ANY($1::uuid[])
         AND (c.data_saldo_inicial IS NULL OR c.data_saldo_inicial <= $2::date)`, [ents, hoje]))[0]),
    globais ? fonte("folha", () => resumoMeses(t.ano)) : null,
    fonte("pendências", () => minhasPendencias(u)),
    fonte("comercial", () => painelComercial(u, { de: t.inicio, ate: t.fim, temporada: t.ano })),
    fonte("compras", () => painelCompras(u, mes)),
    globais ? fonte("estoque", () => painelEstoque(u)) : null,
    fonte("patrimônio", () => painelPropriedades(u)),
    globais ? fonte("nutrição", () => listarCardapios(u, { de: hoje, ate: hoje, status: "publicado" })) : null,
    fonte("futebol", async () => {
      const pro = (await minhasEquipes(u)).filter((e) => e.codigo === "PRO" && e.tipo === "profissional");
      if (!pro.length) return null;
      const [fisio, listas, atletas, agendas] = await Promise.all([
        fonte("boletim", () => boletim(u, pro[0].id)),
        Promise.all(pro.map((e) => disponibilidade(u, { equipe: e.id }))),
        elenco(u, pro.map((e) => e.id)),
        Promise.all(pro.map((e) => agenda(u, { equipe: e.id, de: hoje, ate: addDias(hoje, 60) }))),
      ]);
      const situacoes = [...new Map(listas.flat().map((a) => [a.atleta_id, a])).values()];
      const ativos = atletas.filter((a) => a.ativo);
      const jogo = agendas.flatMap((a) => a.jogos).filter((j) => j.status === "agendado")
        .sort((a,b) => (a.data + (a.horario ?? "24:00")).localeCompare(b.data + (b.horario ?? "24:00")))[0];
      return { boletim: !fisio || fisio.erro ? null : { em: fisio.atualizado, acompanhados: fisio.acompanhados,
          falha: fisio.falha || fisio.de !== hoje, pendentes: fisio.pendencias + fisio.atletas.filter(a => a.estado === "conferir").length },
        total: situacoes.length, disponiveis: situacoes.filter((a) => a.situacao === "disponivel").length,
        restritos: situacoes.filter((a) => a.situacao === "restrito").length,
        indisponiveis: situacoes.filter((a) => a.situacao === "indisponivel").length,
        contratosVencendo: ativos.filter((a) => a.contrato_fim && a.contrato_fim >= hoje && a.contrato_fim <= addDias(hoje, 60)).length,
        contratosVencidos: ativos.filter((a) => a.contrato_fim && a.contrato_fim < hoje).length,
        semContrato: ativos.filter((a) => !a.contrato_fim).length,
        jogo: jogo ? { id: jogo.id, adversario: jogo.adversario, mando: jogo.mando, data: jogo.data, horario: jogo.horario, competicao: jogo.competicao } : null };
    }),
    globais ? fonte("montagem", async () => (await listarMontagens(u)).find((m) => m.temporada === t.ano && !m.arquivado) ?? null) : null,
    fonte("agenda", () => agendaDoInicio(u)),
    fonte("jurídico", async () => (await query<{ vigentes: number; minutas: number }>(
      `SELECT COUNT(*) FILTER (WHERE especie='contrato' AND status IN ('assinado','vigente') AND vigencia_inicio <= $2::date
        AND (vigencia_fim IS NULL OR vigencia_fim >= $2::date))::int vigentes,
        COUNT(*) FILTER (WHERE status IN ('rascunho','em_revisao','revisado','aprovado'))::int minutas
       FROM jur_contratos WHERE entidade_id=ANY($1::uuid[])`, [ents, hoje]))[0]),
    fonte("rh",()=>resumoRH(u,hoje)),
    fonte("alojamento",()=>lotacaoUnidades(u,hoje)),
    fonte("comunicacao",()=>resumoComunicacao(u,t.ano)),
  ]);
  const folhaMes = folha?.find((f) => f.competencia === mes);
  return {
    ano: t.ano, mes, hoje, fin, caixa,
    folha: folhaMes && folhaMes.pessoas > 0 ? {
      bruto: Object.entries(folhaMes.porGrupo).filter(([g]) => g !== "Outras despesas").reduce((a, [, v]) => a + v, 0),
      pessoas: folhaMes.pessoas, fechado: folhaMes.fechado,
    } : null,
    folhaConsultada: folha !== null, pendencias, comercial, compras, estoque, propriedades, cardapios, futebol, montagem, programacao, juridico, rh, alojamento, comunicacao,
  };
}

export type DadosPresidencia = Awaited<ReturnType<typeof dadosPresidencia>>;
