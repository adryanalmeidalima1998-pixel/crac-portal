import { query } from "../db";
import { idsEntidades } from "../entidades";
import { hoje, type U } from "./base";
import { modelos } from "./modelos";
import { inclui } from "./motor";
import { situacaoCertidao } from "./prestacao";
import type { Pendencia } from "../pendencias";
export async function alertasProcessos(u: U) {
  const es = await idsEntidades(u),
    out: Pendencia[] = [];
  const tipos = Object.keys(modelos).filter((k) =>
    inclui(modelos[k].leitura, u.perfil),
  );
  const rows = await query(
    `SELECT g.id,g.tipo,g.estado,g.entidade,g.autor,g.versao,EXISTS(SELECT 1 FROM gov_tarefas t WHERE t.processo=g.id AND t.versao=g.versao AND t.usuario=$1) tarefa_diaria,g.dados->>'validade' validade,g.dados->>'proxima' proxima,g.dados->>'resposta' resposta,g.dados->>'prazo' prazo,g.dados->>'expira' expira,g.dados->>'tarefa' tarefa,g.dados->>'utilizacao' utilizacao,EXISTS(SELECT 1 FROM gov_eventos a WHERE a.alvo=g.id AND a.area='ciencia' AND a.autor=$1 AND a.dados->>'versao'=g.versao::text) lido FROM gov_processos g WHERE g.entidade=ANY($2::uuid[]) AND (g.autor=$1 OR g.tipo=ANY($3::text[])) ORDER BY g.atualizado DESC`,
    [u.id, es, tipos],
  );
  for (const r of rows) {
    const m = modelos[r.tipo];
    if (!m) continue;
    const decisao = m.passos.some(
      (p) =>
        p.de &&
        inclui(p.de, r.estado) &&
        inclui(p.perfis, u.perfil) &&
        (!p.indep || u.id !== r.autor),
    );
    const data = r.validade || r.prazo || r.expira;
    const vence = data && Date.parse(data) - Date.parse(hoje()) <= 7 * 86400000;
    const risco =
      r.tarefa_diaria ||
      (r.tipo === "regularidade" &&
        !["regular", "positiva com efeitos de negativa"].includes(
          situacaoCertidao(r),
        )) ||
      r.estado === "diligência" ||
      (r.estado === "reservada" && r.utilizacao?.includes("alerta")) ||
      (r.tarefa && r.estado === "revisão");
    const retorno = r.autor === u.id && !r.lido && r.versao > 1;
    if (!retorno && !risco && (!decisao || (r.lido && !vence))) continue;
    out.push({
      id: "gov-" + r.id,
      titulo: m.nome,
      modulo: "Governança",
      nivel: risco || vence ? "alerta" : decisao ? "info" : "atencao",
      qtd: 1,
      detalhe:
        r.estado +
        " · " +
        r.id.slice(0, 8) +
        (vence ? " · confira o prazo" : ""),
      href:
        "/processos?tipo=" + r.tipo + "&entidade=" + r.entidade + "&id=" + r.id,
    });
  }
  if (["financeiro", "presidencia", "admin"].includes(u.perfil)) {
    const n = await query(
      "SELECT id FROM fin_destinos WHERE entidade=ANY($1::uuid[]) AND estado IN('divergente','pendente')",
      [es],
    );
    if (n.length)
      out.push({
        id: "gov-banco",
        titulo: "Titularidade pendente",
        modulo: "Tesouraria",
        nivel: "alerta",
        qtd: n.length,
        detalhe: "Revisar evidências por entidade",
        href: "/financeiro/tesouraria#destinos",
      });
  }
  return out;
}
