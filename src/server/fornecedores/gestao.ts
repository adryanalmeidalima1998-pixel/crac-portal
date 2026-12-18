import "server-only";
import { z } from "zod";
import {
  itens,
  etapas,
  contratos,
  estados,
  resultados,
  aceito,
  type Item,
} from "@/lib/fornecedores";
import { query, transaction } from "../db";
import { idsEntidades } from "../entidades";
import type { Usuario } from "../auth";
import { arquivo, abrir } from "./portal";
import { ErroFornecedor, hoje } from "./regras";
export const gestor = (u: Usuario) =>
  !u.trocar_senha && ["admin", "presidencia"].includes(u.perfil);
export const equipe = (u: Usuario) =>
  gestor(u) || (!u.trocar_senha && u.perfil === "compras");
const uuid = z.string().uuid(),
  texto = z.string().trim().min(4).max(1600),
  dia = z.iso.date();
export async function operar(u: Usuario, f: FormData) {
  if (!equipe(u)) throw new ErroFornecedor("Acesso restrito.");
  const ids = await idsEntidades(u),
    op = String(f.get("op")),
    get = (k: string) => texto.parse(f.get(k)),
    data = (k: string) => dia.parse(f.get(k));
  return transaction(async (c) => {
    const aud = async (id: string) =>
      c.query("INSERT INTO auditoria(usuario_id,acao,alvo) VALUES($1,$2,$3)", [
        u.id,
        "fornecedor." + op,
        id,
      ]);
    if (op === "regra") {
      const e = uuid.parse(f.get("entidade")),
        fonte = f.get("fonte") ? uuid.parse(f.get("fonte")) : null;
      if (
        !gestor(u) ||
        !ids.includes(e) ||
        (fonte &&
          !(
            await c.query(
              "SELECT id FROM fin_fontes WHERE id=$1 AND entidade_id=$2",
              [fonte, e],
            )
          ).rowCount)
      )
        throw new ErroFornecedor("Escopo inválido.");
      const req = z.array(z.enum(itensKeys)).min(1).parse(f.getAll("item"));
      const ini = data("inicio"),
        fim = data("fim");
      if (fim < ini) throw new ErroFornecedor("Vigência inválida.");
      const r = await c.query(
        "INSERT INTO forn_regras(entidade_id,fonte_id,contrato,etapa,requisitos,inicio,fim,ato,autor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
        [
          e,
          fonte,
          z.enum(Object.keys(contratos)).parse(f.get("contrato")),
          z.enum(Object.keys(etapas)).parse(f.get("etapa")),
          req,
          ini,
          fim,
          get("ato"),
          u.id,
        ],
      );
      await aud(r.rows[0].id);
      return;
    }
    const id = uuid.parse(f.get("id"));
    const p = (
      await c.query(
        "SELECT * FROM forn_protocolos WHERE id=$1 AND entidade_id=ANY($2::uuid[]) FOR UPDATE",
        [id, ids],
      )
    ).rows[0];
    if (!p) throw new ErroFornecedor("Protocolo fora do escopo.");
    if (op === "contato" && !p.contato_em) {
      await c.query(
        "UPDATE forn_protocolos SET contato_em=now(),contato_por=$2,contato_ref=$3,estado='analise' WHERE id=$1",
        [id, u.id, get("referencia")],
      );
    } else if (op === "rascunho") {
      await c.query("UPDATE forn_protocolos SET rascunho=$2 WHERE id=$1", [
        id,
        get("texto"),
      ]);
    } else if (op === "conferencia") {
      const item = z.enum(itensKeys).parse(f.get("item")),
        res = z.enum(Object.keys(resultados)).parse(f.get("resultado")),
        d = data("consulta"),
        ate = f.get("validade") ? data("validade") : null;
      if (
        ["banco", "habilitacao"].includes(item) ||
        d > hoje() ||
        (ate && ate < d)
      )
        throw new ErroFornecedor("Revise o item e as datas reais.");
      const arq =
        (await arquivo(c, id, f.get("arquivo"), u.id)) ||
        (f.get("existente") ? uuid.parse(f.get("existente")) : null);
      if (aceito(item, res) && (!arq || !ate))
        throw new ErroFornecedor(
          "Para aceitar, anexe a evidência original e informe validade ou data de revisão.",
        );
      const regra =
        item === "sancoes" && f.get("regra")
          ? z.string().regex(/^\d+$/).parse(f.get("regra"))
          : null;
      if (
        regra &&
        !(
          await c.query(
            "SELECT 1 FROM forn_regras WHERE id=$1 AND entidade_id=$2 AND 'sancoes'=ANY(requisitos)",
            [regra, p.entidade_id],
          )
        ).rowCount
      )
        throw new ErroFornecedor("Regra não aplicável a este protocolo.");
      if (item === "sancoes" && res === "sem_efeito" && !regra)
        throw new ErroFornecedor(
          "Selecione o escopo da regra para concluir a revisão.",
        );
      await c.query(
        "INSERT INTO forn_conferencias(protocolo_id,item,resultado,escopo,fonte,referencia,consultado,validade,arquivo_id,autor,regra_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          id,
          item,
          res,
          get("escopo"),
          get("fonte"),
          get("referencia"),
          d,
          ate,
          arq,
          u.id,
          regra,
        ],
      );
    } else if (
      op === "banco" &&
      gestor(u) &&
      p.banco &&
      p.contato_em &&
      !p.banco_em
    ) {
      if (f.get("titular") !== p.documento || f.get("confirma") !== "on")
        throw new ErroFornecedor(
          "Confira o documento normalizado e a titularidade.",
        );
      const prova = await arquivo(c, id, f.get("arquivo"), u.id);
      if (!prova)
        throw new ErroFornecedor("Anexe a comprovação de titularidade.");
      await c.query(
        "UPDATE forn_protocolos SET banco_em=now(),banco_validado_por=$2,banco_ref=$3 WHERE id=$1",
        [id, u.id, get("referencia") + " · " + prova],
      );
    } else if (op === "decidir" && gestor(u)) {
      const estado = z
        .enum(Object.keys(estados).filter((k) => k !== "recebido"))
        .parse(f.get("estado"));
      let parceiro = p.parceiro_id;
      const ate = f.get("validade") ? data("validade") : null;
      if (estado === "habilitado") {
        if (
          !p.contato_em ||
          !ate ||
          ate < hoje() ||
          (p.banco && !p.banco_em) ||
          f.get("conferido") !== "on"
        )
          throw new ErroFornecedor(
            "Confirme contato, duplicidades, validade e titularidade de eventual conta.",
          );
        await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          p.documento,
        ]);
        const match = (
          await c.query(
            "SELECT id,ativo FROM parceiros WHERE documento=$1 FOR UPDATE",
            [p.documento],
          )
        ).rows[0];
        if (match) {
          if (!match.ativo || f.get("vinculo") !== match.id)
            throw new ErroFornecedor(
              "Confira o vínculo exato e o parceiro ativo antes da aprovação.",
            );
          parceiro = match.id;
          await c.query(
            "UPDATE parceiros SET papeis=array_append(papeis,'fornecedor') WHERE id=$1 AND NOT 'fornecedor'=ANY(papeis)",
            [parceiro],
          );
        } else {
          if (p.parceiro_id || f.get("vinculo"))
            throw new ErroFornecedor(
              "Documento do parceiro mudou. Revise o cadastro.",
            );
          parceiro = (
            await c.query(
              "INSERT INTO parceiros(nome,nome_fantasia,documento,tipo_pessoa,papeis,email,telefone,cidade,criado_por) VALUES($1,$2,$3,$4,'{fornecedor}',$5,$6,$7,$8) RETURNING id",
              [
                p.nome,
                p.fantasia,
                p.documento,
                p.documento.length === 11 ? "PF" : "PJ",
                p.email,
                p.telefone,
                p.cidade,
                u.id,
              ],
            )
          ).rows[0].id;
        }
      }
      await c.query(
        "INSERT INTO forn_decisoes(protocolo_id,estado,criterio,referencia,autor,validade) VALUES($1,$2,$3,$4,$5,$6)",
        [id, estado, get("criterio"), get("referencia"), u.id, ate],
      );
      await c.query(
        "UPDATE forn_protocolos SET estado=$2,validade=$3,parceiro_id=$4,atualizado_em=clock_timestamp() WHERE id=$1",
        [id, estado, ate, parceiro],
      );
    } else throw new ErroFornecedor("Ação não autorizada nesta fase.");
    await aud(id);
  });
}
const itensKeys = Object.keys(itens) as Item[];
export async function painel(u: Usuario, id?: string) {
  if (!equipe(u)) throw new ErroFornecedor("Acesso restrito.");
  const ids = await idsEntidades(u);
  const lista = await query<any>(
    `SELECT f.id,f.nome,f.documento,f.estado,f.validade::text ate,e.nome_curto entidade,f.criado_em::date::text dia,
 EXISTS(SELECT 1 FROM parceiros a WHERE a.documento=f.documento) OR EXISTS(SELECT 1 FROM forn_protocolos outro WHERE outro.documento=f.documento AND outro.id<>f.id AND outro.entidade_id=ANY($1::uuid[])) duplicado
 FROM forn_protocolos f JOIN entidades e ON e.id=f.entidade_id WHERE f.entidade_id=ANY($1::uuid[]) ORDER BY f.criado_em DESC`,
    [ids],
  );
  const regras = await query<any>(
    `SELECT r.*,r.inicio::text ini,r.fim::text ate,e.nome_curto entidade,f.nome fonte FROM forn_regras r JOIN entidades e ON e.id=r.entidade_id LEFT JOIN fin_fontes f ON f.id=r.fonte_id WHERE r.entidade_id=ANY($1::uuid[]) ORDER BY r.id DESC`,
    [ids],
  );
  const fontes = await query<any>(
    "SELECT f.id,e.nome_curto||' · '||f.nome nome FROM fin_fontes f JOIN entidades e ON e.id=f.entidade_id WHERE f.entidade_id=ANY($1::uuid[])",
    [ids],
  );
  if (!id || !lista.some((x) => x.id === id))
    return { lista, regras, fontes, detalhe: null };
  const [p] = await query<any>(
    "SELECT f.*,p.id exato,p.nome existente FROM forn_protocolos f LEFT JOIN parceiros p ON p.documento=f.documento WHERE f.id=$1 AND f.entidade_id=ANY($2::uuid[])",
    [id, ids],
  );
  const [arquivos, historico, decisoes] = await Promise.all([
    query<any>(
      "SELECT id,hash,criado_em::date::text dia FROM forn_arquivos WHERE protocolo_id=$1",
      [id],
    ),
    query<any>(
      "SELECT c.*,c.validade::text ate,c.consultado::text dia,u.nome autor_nome FROM forn_conferencias c JOIN usuarios u ON u.id=c.autor WHERE protocolo_id=$1 ORDER BY c.id DESC",
      [id],
    ),
    query<any>(
      "SELECT d.*,d.validade::text ate,d.criado_em::date::text dia,u.nome autor_nome FROM forn_decisoes d JOIN usuarios u ON u.id=d.autor WHERE protocolo_id=$1 ORDER BY d.id DESC",
      [id],
    ),
  ]);
  const banco =
    gestor(u) && p.contato_em && p.banco
      ? abrir(p.banco, id + "banco").toString()
      : null;
  return {
    lista,
    regras,
    fontes,
    detalhe: { p, arquivos, historico, decisoes, banco },
  };
}
