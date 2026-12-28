import { GuiaSetor } from "@/components/guia-setor";
import { rotinaDisponivel } from "@/server/esquema-rotina";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { exigirSessaoIndividual, PERFIS } from "@/server/auth";
import { entidadesDoUsuario } from "@/server/entidades";
import { query } from "@/server/db";
import { abreRotina, classes, despachos } from "@/lib/rotina";
import { moedaCent } from "@/lib/previsao";
import { hojeBR } from "@/lib/periodo";
import { acao } from "./acoes";
import s from "@/components/custo-goiano.module.css";
const labels: Record<string, string> = {
  mensagem: "Perguntar à Presidência",
  despesa: "Protocolar despesa",
  urgencia: "Registrar urgência até R$ 150",
  tarefa: "Atribuir tarefa à Supervisão",
};
export default async function Rotina({
  searchParams,
}: {
  searchParams: Promise<{
    entidade?: string;
    mes?: string;
    ok?: string;
    erro?: string;
  }>;
}) {
  const u = await exigirSessaoIndividual(),
    p = u.perfil;
  if (u.trocar_senha) redirect("/trocar-senha");
  if (!abreRotina(p)) notFound();
  if (!(await rotinaDisponivel()))
    return (
      <main className="card stack">
        <h1>Rotina</h1>
        <p>Aguardando a atualização 061 do banco. Avise a Administração.</p>
        <Link href="/">Voltar ao início</Link>
      </main>
    );
  const sp = await searchParams,
    ents = await entidadesDoUsuario(u);
  const e = ents.find((a) => a.id === sp.entidade) ?? ents[0];
  const rel = ["vice", "tesouraria"].includes(p);
  const mes = /^20\d{2}-(0[1-9]|1[012])$/.test(sp.mes ?? "")
    ? sp.mes!
    : hojeBR().iso.slice(0, 7);
  const titulos =
    e && rel
      ? await query<{ tipo: string; qtd: string; total: string }>(
          "SELECT tipo,count(*) qtd,sum(valor_total*100)::bigint total FROM fin_titulos WHERE entidade_id=$1 AND competencia=$2 AND cancelado_em IS NULL GROUP BY tipo",
          [e.id, mes + "-01"],
        )
      : [];
  type Evento = { etapa: string; observacao: string };
  const itens = e
    ? await query<{
        id: string;
        autor: string;
        nome: string;
        assunto: string;
        classe: string;
        referencia: string;
        centavos: string;
        prazo: string;
        quando: string;
        historico: Evento[];
      }>(
        `SELECT r.id,r.autor,r.classe,r.assunto,r.referencia,r.centavos,to_char(r.prazo,'DD/MM/YYYY') prazo,u.nome,to_char(r.criado AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') quando,
 COALESCE((SELECT json_agg(json_build_object('etapa',d.etapa,'observacao',d.observacao) ORDER BY d.criado) FROM rotina_despachos d WHERE d.protocolo=r.id),'[]') historico
 FROM rotina_protocolos r JOIN usuarios u ON u.id=r.autor
 WHERE r.entidade=$1 AND (r.autor=$2 OR $3='presidencia' OR ($3='pagamentos' AND r.classe='despesa') OR ($3='supervisor' AND r.classe='tarefa'))
 ORDER BY EXISTS(SELECT FROM rotina_despachos d WHERE d.protocolo=r.id), (r.classe='urgencia') DESC, r.prazo ASC NULLS LAST, r.criado DESC LIMIT 40`,
        [e.id, u.id, p],
      )
    : [];
  return (
    <div style={{ padding: "clamp(14px,3vw,36px)" }}>
      <main className={s.wrap}>
        <div className={s.head}>
          <div>
            <small>CRAC · {PERFIS[p]}</small>
            <h1>{u.nome}</h1>
          </div>
          <div className={s.buttons}>
            {["executivo", "presidencia"].includes(p) && (
              <Link href="/">Início</Link>
            )}
            <Link href="/trocar-senha">Trocar senha</Link>
            <form action="/api/auth/sair" method="post">
              <button>Sair</button>
            </form>
          </div>
        </div>
        <GuiaSetor perfil={p}/>
        {!e ? (
          <p>Solicite ao administrador o vínculo com a entidade.</p>
        ) : (
          <>
            <div className={s.buttons}>
              {ents.map((a) => (
                <Link key={a.id} href={"/rotina?entidade=" + a.id}>
                  {a.id === e.id ? <b>{a.nome_curto} · atual</b> : a.nome_curto}
                </Link>
              ))}
            </div>
            {sp.erro && (
              <p role="alert">
                Confira a permissão, a referência e o valor. Uma urgência tem
                limite de R$ 150,00 e não admite fracionamento.
              </p>
            )}
            {sp.ok && (
              <p role="status">
                Protocolo atualizado. Nenhum pagamento efetuado.
              </p>
            )}
            {rel && (
              <section className={s.card}>
                <h2>Títulos por competência</h2>
                <form className={s.grid}>
                  <input type="hidden" name="entidade" value={e.id} />
                  <label>
                    Competência
                    <input type="month" name="mes" defaultValue={mes} />
                  </label>
                  <button>Consultar</button>
                </form>
                {titulos.map((t) => (
                  <div key={t.tipo} className={s.par}>
                    <span>
                      {t.qtd} títulos a {t.tipo}
                    </span>
                    <b>{moedaCent(Number(t.total))}</b>
                  </div>
                ))}
                <small>
                  {!titulos.length && "Sem títulos no período. "}Valores
                  originais dos títulos não cancelados. A posição de caixa
                  depende da conciliação.
                </small>
              </section>
            )}
            <section className={s.card}>
              <h2>Rotina da equipe</h2>
              <p>
                Registre a referência do documento no canal privado. Mantenha
                senhas, informações clínicas e dados bancários fora das
                mensagens. A conferência interna não substitui o fluxo de
                compras ou pagamento.
              </p>
              {classes(p)
                .filter((k) => !(p === "presidencia" && k === "mensagem"))
                .map((k) => (
                  <details key={k}>
                    <summary>{labels[k]}</summary>
                    <form className="stack" action={acao}>
                      <input type="hidden" name="entidade" value={e.id} />
                      <input type="hidden" name="id" value={randomUUID()} />
                      <input type="hidden" name="classe" value={k} />
                      <label>
                        {k === "urgencia"
                          ? "Ocorrência e justificativa"
                          : "Descrição"}
                        <textarea
                          name="assunto"
                          required
                          minLength={5}
                          maxLength={320}
                        />
                      </label>
                      {k === "tarefa" && (
                        <label>
                          Prazo
                          <input type="date" name="prazo" required />
                        </label>
                      )}
                      {["urgencia", "despesa"].includes(k) && (
                        <>
                          <label>
                            Valor em reais
                            <input name="valor" inputMode="decimal" required />
                          </label>
                          <label>
                            Protocolo do documento ou comprovante
                            <input
                              name="referencia"
                              minLength={3}
                              maxLength={96}
                              required
                            />
                          </label>
                        </>
                      )}
                      {k === "urgencia" && (
                        <small>
                          A Presidência verá o registro para ciência. Mantenha a
                          autorização formal do gasto e o comprovante no
                          processo original.
                        </small>
                      )}
                      <button>Registrar</button>
                    </form>
                  </details>
                ))}
            </section>
            <section className={s.card}>
              <h2>
                {p === "auxiliar" ? "Meus protocolos" : "Em acompanhamento"}
              </h2>
              {!itens.length && <p>Nenhum protocolo disponível.</p>}
              {itens.map((x) => (
                <details key={x.id}>
                  <summary>
                    {x.historico.at(-1)?.etapa ?? "Pendente"} · {x.classe} ·{" "}
                    {x.prazo ? String(x.prazo).slice(0, 10) : x.quando} ·{" "}
                    {x.assunto.slice(0, 55)}
                  </summary>
                  <p>{x.assunto}</p>
                  <small>
                    {x.nome} · {x.quando} · {x.id.slice(0, 8)} {x.referencia}{" "}
                    {x.centavos && moedaCent(Number(x.centavos))}
                  </small>
                  {x.historico.map((h) => (
                    <p key={h.etapa}>
                      {h.etapa} · {h.observacao}
                    </p>
                  ))}
                  {despachos(
                    p,
                    x.classe,
                    x.autor === u.id,
                    x.historico.map((h) => h.etapa),
                  ).map((a) => (
                    <form className="stack" action={acao} key={a}>
                      <input type="hidden" name="entidade" value={e.id} />
                      <input type="hidden" name="id" value={x.id} />
                      <input type="hidden" name="etapa" value={a} />
                      <label>
                        Observação
                        <input
                          name="obs"
                          required
                          minLength={3}
                          maxLength={400}
                        />
                      </label>
                      <button>
                        {
                          (
                            {
                              respondido: "Responder",
                              concluido: "Concluir tarefa",
                              ciente: "Registrar ciência",
                              conferido: "Conferir para lançamento",
                              devolvido: "Devolver para correção",
                            } as Record<string, string>
                          )[a]
                        }
                      </button>
                    </form>
                  ))}
                </details>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
