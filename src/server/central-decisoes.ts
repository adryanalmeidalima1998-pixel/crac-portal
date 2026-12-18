import "server-only";
import { randomUUID } from "node:crypto";
import type { Usuario } from "./auth";
import { query } from "./db";
import { idsEntidades } from "./entidades";
import { listarRequisicoes, aprovarRequisicao, devolverRequisicao, recusarRequisicao } from "./compras/requisicoes";
import { listarPedidos, aprovarPedido, devolverPedido, recusarPedido } from "./compras/pedidos";
import { executarAcao } from "./juridico/contratos";
import { decidirInventario } from "./almoxarifado";
import { pendenciasConfiguracao, resolverPendencia } from "./cadastros";
import { podeAcaoContrato, type StatusContrato } from "@/lib/juridico/contratos";
import { podeCentral, validaDecisao, type TipoDecisao } from "@/lib/central-decisoes";
export type ItemDecisao = { tipo: TipoDecisao; id: string; numero: string; titulo: string; detalhe: string; responsavel: string; entidade: string; valor: number | null; prazo: string | null; prioridade: string; href: string };
export type HistoricoDecisao = { tipo: TipoDecisao; id: string; numero: string; acao: string; usuario: string | null; motivo: string | null; quando: string; chave: string; href: string };
export class ErroCentral extends Error {}
export function exigirCentral(u: Usuario) { if (!podeCentral(u.perfil)) throw new ErroCentral("Acesso restrito à Presidência e à Administração do portal."); }
export async function filaDecisoes(u: Usuario) {
  exigirCentral(u);
  const ents = await idsEntidades(u);
  const fontes = await Promise.allSettled([
    listarRequisicoes(u,{escopo:"aprovar"}).then(xs=>xs.map((r): ItemDecisao=>({tipo:"requisicao",id:r.id,numero:r.numero,titulo:r.area,detalhe:r.itens+" item(ns) · estimativa de compra",responsavel:r.solicitante,entidade:r.entidade,valor:r.valor,prazo:r.data_necessidade,prioridade:r.prioridade,href:"/compras/requisicoes/"+r.id}))),
    listarPedidos(u,{escopo:"aprovar"}).then(xs=>xs.map((p): ItemDecisao=>({tipo:"pedido",id:p.id,numero:p.numero,titulo:p.fornecedor,detalhe:p.requisicoes.join(", ") || "Compra direta",responsavel:p.criador,entidade:p.entidade,valor:p.total,prazo:p.prazo_entrega,prioridade:"normal",href:"/compras/pedidos/"+p.id}))),
    query<{id:string;numero:string;objeto:string;tipo:string;entidade:string;criador:string;criado_por:string;status:StatusContrato;versao_atual:number;valor_total:number;inicio:string}>(`SELECT k.id,k.numero,k.objeto,t.nome tipo,e.nome_curto entidade,u.nome criador,k.criado_por,k.status,k.versao_atual,k.valor_total::float valor_total,k.vigencia_inicio::text inicio
      FROM jur_contratos k JOIN jur_tipos t ON t.id=k.tipo_id JOIN entidades e ON e.id=k.entidade_id JOIN usuarios u ON u.id=k.criado_por WHERE k.entidade_id=ANY($1::uuid[]) AND k.status='revisado'`,[ents]).then(xs=>xs.filter(k=>podeAcaoContrato("aprovar",u,k,true).ok).map((k):ItemDecisao=>({tipo:"contrato",id:k.id,numero:k.numero,titulo:k.tipo,detalhe:"Versão "+k.versao_atual+" · "+k.objeto,responsavel:k.criador,entidade:k.entidade,valor:k.valor_total,prazo:k.inicio,prioridade:"normal",href:"/juridico/contratos/"+k.id}))),
    query<{id:string;numero:string;local:string;entidade:string;enviado:string|null;divergentes:number;valor:number|null}>(`SELECT v.id,v.numero,l.nome local,e.nome_curto entidade,u.nome enviado,
       COUNT(*) FILTER (WHERE x.quantidade_contada<>x.saldo_sistema)::int divergentes,
       CASE WHEN COUNT(*) FILTER (WHERE x.quantidade_contada<>x.saldo_sistema AND x.custo_unitario IS NULL)>0 THEN NULL ELSE COALESCE(SUM((x.quantidade_contada-x.saldo_sistema)*x.custo_unitario),0)::float END valor
       FROM est_inventarios v JOIN est_locais l ON l.id=v.local_id JOIN entidades e ON e.id=l.entidade_id LEFT JOIN usuarios u ON u.id=v.enviado_por LEFT JOIN est_inventario_itens x ON x.inventario_id=v.id
       WHERE l.entidade_id=ANY($1::uuid[]) AND v.status='aguardando' AND v.enviado_por IS DISTINCT FROM $2::uuid
       AND NOT EXISTS (SELECT 1 FROM est_inventario_itens i WHERE i.inventario_id=v.id AND i.contado_por=$2) GROUP BY v.id,l.nome,e.nome_curto,u.nome`,[ents,u.id]).then(xs=>xs.map((v):ItemDecisao=>({tipo:"inventario",id:v.id,numero:v.numero,titulo:v.local,detalhe:v.divergentes+" divergência(s) · valor líquido estimado",responsavel:v.enviado??"Não informado",entidade:v.entidade,valor:v.valor,prazo:null,prioridade:"normal",href:"/estoque/gestao?inventario="+v.id}))),
    pendenciasConfiguracao().then(xs=>xs.map((p):ItemDecisao=>({tipo:"configuracao",id:p.chave,numero:"Definição",titulo:p.titulo,detalhe:p.descricao,responsavel:p.responsavel,entidade:"Portal",valor:null,prazo:p.prazo,prioridade:"normal",href:"/configuracoes"}))),
  ]);
  const detalhes=await query(`SELECT p.id,p.excecao,p.cotacao_justificativa,(SELECT count(*) FROM fin_dossie WHERE pedido_id=p.id) arquivos,
  (SELECT string_agg(DISTINCT f.nome,', ') FROM fin_fonte_rateios r JOIN fin_fontes f ON f.id=r.fonte_id WHERE pedido_id=p.id) fontes,
  (SELECT string_agg(a.nome||' R$ '||q.valor_total||' / '||q.prazo_entrega_dias||'d',' · ' ORDER BY q.valor_total) FROM cmp_cotacoes q JOIN parceiros a ON a.id=q.fornecedor_id WHERE pedido_id=p.id) opcoes
  FROM cmp_pedidos p WHERE p.entidade_id=ANY($1::uuid[]) AND status='aguardando_aprovacao'`,[ents])
  for(const fila of fontes)if(fila.status==="fulfilled")for(const it of fila.value)if(it.tipo==="pedido"){
    const d=detalhes.find(x=>x.id===it.id)
    if(d){it.detalhe=[it.detalhe,d.fontes??"Sem fonte vinculada",d.arquivos+" anexos",d.opcoes,d.cotacao_justificativa,d.excecao&&"Exceção para assinatura · "+d.excecao.motivo].filter(Boolean).join(" · ");it.href+="#propostas"}
  }
  const tipos: TipoDecisao[]=["requisicao","pedido","contrato","inventario","configuracao"];
  return { itens: fontes.flatMap(s=>s.status==="fulfilled"?s.value:[]).sort((a,b)=>({urgente:0,alta:1,normal:2,baixa:3}[a.prioridade]??2)-({urgente:0,alta:1,normal:2,baixa:3}[b.prioridade]??2)||(a.prazo??"9999").localeCompare(b.prazo??"9999")),
    falhas:tipos.filter((_,i)=>fontes[i].status==="rejected") };
}
export async function decidirCentral(u:Usuario, tipo:TipoDecisao, id:string, acao:string, motivo:string) {
  exigirCentral(u);
  const erro=validaDecisao(tipo,acao,motivo); if(erro) throw new ErroCentral(erro);
  // Reconsulta a alçada e estado do item. Cada rotina nativa valida novamente dentro da transação.
  const fila=await filaDecisoes(u);
  if(!fila.itens.some(x=>x.tipo===tipo&&x.id===id)) throw new ErroCentral("O documento não está mais disponível para sua decisão. Atualize a fila.");
  const m=motivo.trim();
  switch(tipo){
    case "requisicao": return acao==="aprovar"?aprovarRequisicao(u,id,m||null):acao==="devolver"?devolverRequisicao(u,id,m):recusarRequisicao(u,id,m);
    case "pedido": return acao==="aprovar"?aprovarPedido(u,id,m||null,randomUUID()):acao==="devolver"?devolverPedido(u,id,m,randomUUID()):recusarPedido(u,id,m,randomUUID());
    case "contrato": return executarAcao(u,id,acao as "aprovar"|"devolver",{motivo:m||null,chave:randomUUID()});
    case "inventario": return decidirInventario(u,id,acao as "autorizar"|"recontar"|"cancelar",m||null);
    case "configuracao": return resolverPendencia(u,id,m);
  }
}
export async function historicoCentral(u:Usuario):Promise<HistoricoDecisao[]> {
  exigirCentral(u); const ents=await idsEntidades(u);
  return query<HistoricoDecisao>(`WITH eventos AS (
    SELECT 'requisicao' tipo,r.id::text id,r.numero,h.acao,h.usuario_id,h.motivo,h.criado_em,'r'||h.id chave,'/compras/requisicoes/'||r.id href FROM cmp_requisicao_historico h JOIN cmp_requisicoes r ON r.id=h.requisicao_id WHERE r.entidade_id=ANY($1::uuid[]) AND h.acao IN ('aprovar','devolver','recusar')
    UNION ALL SELECT 'pedido',p.id::text,p.numero,h.acao,h.usuario_id,h.motivo,h.criado_em,'p'||h.id,'/compras/pedidos/'||p.id FROM cmp_pedido_historico h JOIN cmp_pedidos p ON p.id=h.pedido_id WHERE p.entidade_id=ANY($1::uuid[]) AND h.acao IN ('aprovar','devolver','recusar')
    UNION ALL SELECT 'contrato',k.id::text,k.numero,h.acao,h.usuario_id,h.motivo,h.criado_em,'j'||h.id,'/juridico/contratos/'||k.id FROM jur_historico h JOIN jur_contratos k ON k.id=h.contrato_id WHERE k.entidade_id=ANY($1::uuid[]) AND h.acao IN ('aprovar','devolver','assinar')
    UNION ALL SELECT 'inventario',v.id::text,v.numero,replace(a.acao,'estoque.inventario_',''),a.usuario_id,a.detalhes->>'motivo',a.criado_em,'i'||a.id,'/estoque/gestao?inventario='||v.id FROM auditoria a JOIN est_inventarios v ON v.numero=a.alvo JOIN est_locais l ON l.id=v.local_id WHERE l.entidade_id=ANY($1::uuid[]) AND a.acao IN ('estoque.inventario_autorizar','estoque.inventario_recontar','estoque.inventario_cancelar')
    UNION ALL SELECT 'configuracao',p.chave,p.titulo,'resolver',p.resolvida_por,p.resolucao,p.resolvida_em,'c'||p.chave,'/configuracoes' FROM pendencias_configuracao p WHERE p.resolvida_em IS NOT NULL
    UNION ALL SELECT 'configuracao',v.chave,p.titulo,'resolver',v.registrado_por,v.decisao,v.criado_em,'cv'||v.chave||v.versao,'/configuracoes' FROM cfg_decisoes_versoes v JOIN pendencias_configuracao p ON p.chave=v.chave WHERE v.status='aprovada'
  ) SELECT e.tipo,e.id,e.numero,e.acao,u.nome usuario,e.motivo,to_char(e.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando,e.chave,e.href FROM eventos e LEFT JOIN usuarios u ON u.id=e.usuario_id ORDER BY e.criado_em DESC LIMIT 200`,[ents]);
}
