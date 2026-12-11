import "server-only";
import { z } from "zod";
import { one, query, transaction } from "../db";
import { idsEntidades } from "../entidades";
import type { Usuario } from "../auth";
import { ErroFutebol, historicoFut, minhasEquipes, podeFut } from "./elenco";
import {
  acessaFrente,
  frentes,
  tarefasDoJogo,
  temOperacao,
} from "@/lib/futebol/operacao";

export type AtletaPartida = {
  id: number;
  nome: string;
  numero: number | null;
  papel: "Titular" | "Reserva";
  capitao: boolean;
};
type Partida = {
  id: string;
  equipe_id: string;
  equipe: string;
  adversario: string;
  mando: string;
  dia: string;
  horario: string | null;
  competicao: string | null;
  local: string | null;
  status: string;
};
export async function jogosOperacionais(u: Usuario, id?: string) {
  if (
    !temOperacao(u.perfil) ||
    (id !== undefined && !z.uuid().safeParse(id).success)
  )
    return [];
  const equipes =
    u.perfil === "comissao" ? (await minhasEquipes(u)).map((e) => e.id) : null;
  return query<Partida>(
    `SELECT j.id,j.equipe_id,e.nome equipe,j.adversario,j.mando,j.data::text dia,to_char(j.horario,'HH24:MI') horario,j.competicao,j.local,j.status
 FROM fut_jogos j JOIN fut_equipes e ON e.id=j.equipe_id WHERE e.entidade_id=ANY($1) AND ($2::uuid[] IS NULL OR e.id=ANY($2)) AND ($3::uuid IS NULL OR j.id=$3)
 ORDER BY j.data<current_date,abs(j.data-current_date),j.horario`,
    [await idsEntidades(u), equipes, id ?? null],
  );
}
export async function operacao(u: Usuario, id: string) {
  const [j] = await jogosOperacionais(u, id);
  if (!j) return null;
  const itens = tarefasDoJogo(j.mando).filter((t) =>
    acessaFrente(u.perfil, frentes[t.setor]),
  );
  const registros = await query<{
    chave: string;
    situacao: string;
    observacao: string;
    responsavel: string;
    versao: number;
  }>(
    "SELECT chave,situacao,observacao,responsavel,versao FROM fut_operacao_tarefas WHERE jogo=$1 AND chave=ANY($2)",
    [id, itens.map((i) => i.chave)],
  );
  const tarefas = itens.map((t) => ({
    ...t,
    situacao: "Pendente",
    observacao: "",
    responsavel: "",
    versao: 0,
    ...registros.find((r) => r.chave === t.chave),
  }));
  return { j, tarefas };
}
export async function salvarTarefa(u: Usuario, id: string, f: FormData) {
  const [j] = await jogosOperacionais(u, id);
  const chave = String(f.get("chave")),
    t = j && tarefasDoJogo(j.mando).find((t) => t.chave === chave);
  if (!t || !acessaFrente(u.perfil, frentes[t.setor]))
    throw new ErroFutebol("Tarefa fora do seu acesso.");
  const situacao = z
    .enum(["Pendente", "Em andamento", "Concluída", "Dispensada"])
    .parse(f.get("situacao"));
  const responsavel = z
    .string()
    .trim()
    .min(1)
    .max(120)
    .parse(f.get("responsavel"));
  const observacao = z.string().trim().max(1000).parse(f.get("observacao"));
  if (situacao === "Dispensada" && !observacao)
    throw new ErroFutebol("Informe o motivo da dispensa.");
  const versao = z.coerce.number().int().nonnegative().parse(f.get("versao"));
  await transaction(async (c) => {
    const r =
      versao === 0
        ? await c.query(
            "INSERT INTO fut_operacao_tarefas(jogo,chave,situacao,responsavel,observacao,atualizado_por) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
            [id, chave, situacao, responsavel, observacao, u.id],
          )
        : await c.query(
            "UPDATE fut_operacao_tarefas SET situacao=$3,responsavel=$4,observacao=$5,atualizado_por=$6,versao=versao+1 WHERE jogo=$1 AND chave=$2 AND versao=$7",
            [id, chave, situacao, responsavel, observacao, u.id, versao],
          );
    if (!r.rowCount)
      throw new ErroFutebol(
        "Outra pessoa atualizou esta tarefa. Recarregue antes de editar.",
      );
    await historicoFut(c, u, "jogo", id, "checklist", {
      chave,
      situacao,
      responsavel,
    });
  });
}
const atletasSql = `SELECT DISTINCT s.id,s.nome,s.numero FROM squad s JOIN fut_vinculos v ON v.atleta_id=s.id JOIN fut_jogos j ON j.equipe_id=v.equipe_id WHERE j.id=$1 AND v.inicio<=j.data AND (v.fim IS NULL OR v.fim>=j.data) ORDER BY s.nome,s.id`;
export async function escalaInterna(u: Usuario, id: string) {
  if (!podeFut(u, "programar") || !(await jogosOperacionais(u, id)).length)
    return null;
  const atletas = await query<Omit<AtletaPartida, "papel" | "capitao">>(
    atletasSql,
    [id],
  );
  const escala = await one<{
    elenco: AtletaPartida[];
    versao: number;
    liberar: string;
    publicado: boolean;
  }>(
    "SELECT elenco,versao,to_char(liberar_em AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD\"T\"HH24:MI') liberar,publicado_em IS NOT NULL publicado FROM fut_escalacoes WHERE jogo=$1",
    [id],
  );
  const destinos = escala?.publicado
    ? await query<{ contato: string; token: string }>(
        "SELECT contato,token FROM fut_escalacao_destinos WHERE jogo=$1 AND versao=$2 ORDER BY contato",
        [id, escala.versao],
      )
    : [];
  return { atletas, escala, destinos };
}
export async function alterarEscala(
  u: Usuario,
  id: string,
  f: FormData,
  publicar: boolean,
) {
  if (!podeFut(u, "programar") || !(await jogosOperacionais(u, id)).length)
    throw new ErroFutebol("Sem acesso à escalação.");
  const versao = z.coerce.number().int().nonnegative().parse(f.get("versao"));
  await transaction(async (c) => {
    const j = (
      await c.query("SELECT status FROM fut_jogos WHERE id=$1 FOR UPDATE", [id])
    ).rows[0];
    if (!j || ["adiado", "cancelado"].includes(j.status))
      throw new ErroFutebol("Este jogo está adiado ou cancelado.");
    const atual = (
      await c.query(
        "SELECT *, now()>=liberar_em permitido FROM fut_escalacoes WHERE jogo=$1 FOR UPDATE",
        [id],
      )
    ).rows[0];
    if ((atual?.versao ?? 0) !== versao)
      throw new ErroFutebol("A escalação mudou. Recarregue a partida.");
    if (publicar) {
      if (!atual || atual.publicado_em)
        throw new ErroFutebol("Confira a versão a liberar.");
      if (!atual.permitido)
        throw new ErroFutebol(
          "O horário autorizado de divulgação ainda não chegou.",
        );
      const elenco = atual.elenco as AtletaPartida[];
      if (
        elenco.filter((a) => a.papel === "Titular").length !== 11 ||
        !elenco.some((a) => a.capitao && a.papel === "Titular")
      )
        throw new ErroFutebol(
          "Confira os onze titulares e o capitão antes de liberar.",
        );
      const contatos = [
        ...new Set(
          z
            .string()
            .max(4000)
            .parse(f.get("contatos"))
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ];
      if (!contatos.length || contatos.some((s) => s.length > 120))
        throw new ErroFutebol(
          "Informe um destinatário por linha, com até 120 caracteres.",
        );
      await c.query(
        "UPDATE fut_escalacoes SET publicado_em=now(),publicado_por=$2 WHERE jogo=$1",
        [id, u.id],
      );
      for (const contato of contatos)
        await c.query(
          "INSERT INTO fut_escalacao_destinos(jogo,versao,contato) VALUES($1,$2,$3)",
          [id, versao, contato],
        );
      await historicoFut(c, u, "jogo", id, "escalacao_liberada", {
        versao,
        destinatarios: contatos.length,
      });
    } else {
      const disponiveis = (
        await c.query<Omit<AtletaPartida, "papel" | "capitao">>(atletasSql, [
          id,
        ])
      ).rows;
      const elenco: AtletaPartida[] = [];
      const capitao = String(f.get("capitao") ?? "");
      for (const a of disponiveis) {
        const papel = f.get("atleta_" + a.id);
        if (papel === "Titular" || papel === "Reserva")
          elenco.push({ ...a, papel, capitao: String(a.id) === capitao });
      }
      if (elenco.filter((a) => a.papel === "Titular").length > 11)
        throw new ErroFutebol("Escolha até onze titulares.");
      if (capitao && !elenco.some((a) => a.capitao && a.papel === "Titular"))
        throw new ErroFutebol("O capitão deve estar entre os titulares.");
      const liberar = z.iso
        .datetime({ local: true, precision: -1 })
        .parse(f.get("liberar"));
      await c.query(
        `INSERT INTO fut_escalacoes(jogo,elenco,liberar_em,atualizado_por) VALUES($1,$2,$3::timestamp AT TIME ZONE 'America/Sao_Paulo',$4)
    ON CONFLICT(jogo) DO UPDATE SET elenco=excluded.elenco,liberar_em=excluded.liberar_em,versao=fut_escalacoes.versao+1,publicado_em=NULL,publicado_por=NULL,atualizado_por=excluded.atualizado_por`,
        [id, JSON.stringify(elenco), liberar, u.id],
      );
      await historicoFut(c, u, "jogo", id, "escalacao_rascunho", {
        versao: versao + 1,
      });
    }
  });
}
export async function escalaLiberada(token: string) {
  if (!z.uuid().safeParse(token).success) return null;
  return one<{
    adversario: string;
    dia: string;
    horario: string | null;
    competicao: string | null;
    equipe: string;
    elenco: AtletaPartida[];
    versao: number;
  }>(
    `SELECT j.adversario,j.data::text dia,to_char(j.horario,'HH24:MI') horario,j.competicao,e.nome equipe,s.elenco,s.versao
 FROM fut_escalacao_destinos d JOIN fut_escalacoes s ON s.jogo=d.jogo AND s.versao=d.versao JOIN fut_jogos j ON j.id=s.jogo JOIN fut_equipes e ON e.id=j.equipe_id
 WHERE d.token=$1 AND s.publicado_em IS NOT NULL AND s.liberar_em<=now() AND j.status NOT IN ('adiado','cancelado')`,
    [token],
  );
}

export const podeViagem = (u: Usuario) =>
  [
    "admin",
    "executivo",
    "presidencia",
    "administrativo",
    "comissao",
    "alojamento",
  ].includes(u.perfil);
export async function viagemDoJogo(u: Usuario, id: string) {
  if (!podeViagem(u) || !(await jogosOperacionais(u, id)).length) return null;
  const [viagem, parceiros, atletas] = await Promise.all([
    one(
      `SELECT fornecedor,motorista,embarque,to_char(saida,'YYYY-MM-DD"T"HH24:MI') saida,to_char(retorno,'YYYY-MM-DD"T"HH24:MI') retorno,
 itinerario,hotel,entrada::text,checkout::text,quartos,passageiros,comissao,delegado,protocolo,versao FROM fut_operacao_viagens WHERE jogo=$1`,
      [id],
    ),
    query<{ id: string; nome: string }>(
      "SELECT id,nome FROM parceiros WHERE ativo AND 'fornecedor'=ANY(papeis) ORDER BY nome",
    ),
    query<{ id: number; nome: string }>(atletasSql, [id]),
  ]);
  return { viagem, parceiros, atletas };
}
export async function salvarViagem(u: Usuario, id: string, f: FormData) {
  if (!podeViagem(u) || !(await jogosOperacionais(u, id)).length)
    throw new ErroFutebol("Sem acesso à viagem.");
  const txt = (k: string) =>
    z
      .string()
      .trim()
      .max(2000)
      .parse(f.get(k) ?? "") || null;
  const fornecedor = z.uuid().nullable().parse(txt("fornecedor")),
    hotel = z.uuid().nullable().parse(txt("hotel"));
  const ts = (k: string) =>
    z.iso.datetime({ local: true, precision: -1 }).nullable().parse(txt(k));
  const dt = (k: string) => z.iso.date().nullable().parse(txt(k));
  const saida = ts("saida"),
    retorno = ts("retorno"),
    entrada = dt("entrada"),
    checkout = dt("checkout");
  if (
    (saida && retorno && retorno < saida) ||
    (entrada && checkout && checkout < entrada)
  )
    throw new ErroFutebol("Confira as datas de viagem e hospedagem.");
  const passageiros = [
    ...new Set(
      f
        .getAll("passageiros")
        .map((i) => z.coerce.number().int().positive().parse(i)),
    ),
  ];
  const versao = z.coerce.number().int().nonnegative().parse(f.get("versao"));
  await transaction(async (c) => {
    await c.query("SELECT id FROM fut_jogos WHERE id=$1 FOR UPDATE", [id]);
    const atual = (
      await c.query("SELECT versao FROM fut_operacao_viagens WHERE jogo=$1", [
        id,
      ])
    ).rows[0];
    if ((atual?.versao ?? 0) !== versao)
      throw new ErroFutebol("A viagem foi atualizada. Recarregue a partida.");
    const atletas = (await c.query(atletasSql, [id])).rows;
    if (passageiros.some((i) => !atletas.some((a) => a.id === i)))
      throw new ErroFutebol("Atleta sem vínculo com a equipe no jogo.");
    const parceiros = [...new Set([fornecedor, hotel].filter(Boolean))];
    if (
      (
        await c.query(
          "SELECT id FROM parceiros WHERE id=ANY($1) AND ativo AND 'fornecedor'=ANY(papeis)",
          [parceiros],
        )
      ).rowCount !== parceiros.length
    )
      throw new ErroFutebol("Selecione fornecedores ativos.");
    await c.query(
      `INSERT INTO fut_operacao_viagens(jogo,fornecedor,motorista,embarque,saida,retorno,itinerario,hotel,entrada,checkout,quartos,passageiros,comissao,delegado,protocolo,atualizado_por)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
  ON CONFLICT(jogo) DO UPDATE SET fornecedor=excluded.fornecedor,motorista=excluded.motorista,embarque=excluded.embarque,saida=excluded.saida,retorno=excluded.retorno,itinerario=excluded.itinerario,hotel=excluded.hotel,entrada=excluded.entrada,checkout=excluded.checkout,quartos=excluded.quartos,passageiros=excluded.passageiros,comissao=excluded.comissao,delegado=excluded.delegado,protocolo=excluded.protocolo,atualizado_por=excluded.atualizado_por,versao=fut_operacao_viagens.versao+1`,
      [
        id,
        fornecedor,
        txt("motorista"),
        txt("embarque"),
        saida,
        retorno,
        txt("itinerario"),
        hotel,
        entrada,
        checkout,
        txt("quartos"),
        passageiros,
        txt("comissao"),
        txt("delegado"),
        txt("protocolo"),
        u.id,
      ],
    );
    await historicoFut(c, u, "jogo", id, "viagem", {
      versao: versao + 1,
      atletas: passageiros.length,
    });
  });
}
