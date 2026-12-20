import { Acervo } from "@/components/acervo";
import { Integracoes } from "@/components/integracoes";
import { situacaoCertidao } from "@/server/governanca/prestacao";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { entidadesDoUsuario } from "@/server/entidades";
import { query } from "@/server/db";
import { link, hoje } from "@/server/governanca/base";
import {
  campos,
  inclui,
  lista,
  opcoes,
  sensivel,
  type Passo,
} from "@/server/governanca/motor";
import { modelos } from "@/server/governanca/modelos";
import { Fluxo, Campo } from "@/components/fluxo";
import { PageHead } from "@/components/ui";
import { moeda, data } from "@/lib/format";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ direito?:string; tipo?: string; entidade?: string; id?: string; busca?:string }>;
}) {
  const sp = await searchParams,
    u = await exigirLogin(),
    es = await entidadesDoUsuario(u),
    e = sp.entidade || es[0]?.id;
  if (!es.length) return <p>Solicite a vinculação a uma entidade ativa.</p>;
  const ent = es.find((a) => a.id === e);
  const permitidos = Object.entries(modelos).filter(
    ([, m]) =>
      inclui(m.leitura, u.perfil) ||
      m.passos.some((p) => inclui(p.perfis, u.perfil)),
  );
  permitidos.sort((a, b) => a[1].grupo - b[1].grupo);
  const tipo = sp.tipo || "sugestao",
    m = modelos[tipo];
  if (!ent || !permitidos.some(([k]) => k === tipo)) notFound();
  const ler = inclui(m.leitura, u.perfil);
  const rows = await query(
    "SELECT * FROM gov_processos WHERE entidade=$1 AND tipo=$2 AND ($3 OR autor=$4) AND ($5::text IS NULL OR id::text=$5) ORDER BY atualizado DESC",
    [e, tipo, ler, u.id, sp.id || null],
  );
  const busca=typeof sp.busca==="string"?sp.busca.trim().toLocaleLowerCase("pt-BR").slice(0,120):"";
  const filtradas=tipo==="entrevista"&&busca?rows.filter(x=>[x.dados.objeto,x.dados.rascunho,x.dados.fonte].join(" ").toLocaleLowerCase("pt-BR").includes(busca)):rows;
  const logs = await query(
    "SELECT g.*,u.nome FROM gov_eventos g JOIN usuarios u ON u.id=g.autor WHERE g.area=$1 AND g.alvo=ANY($2::uuid[]) ORDER BY g.id",
    [tipo, rows.map((x) => x.id)],
  );
  const opts: Record<string, [string, string][]> = {};
  const defs = m.passos
    .filter((p) => ler || inclui(p.perfis, u.perfil))
    .flatMap((p) => campos(p.campos));
  for (const t of new Set(defs.map((f) => f.t)))
    if (Object.hasOwn(opcoes, t))
      opts[t] = (await lista(t, e)).map((x) => [x.id, x.nome]);
  if(opts.conteudo&&u.perfil==="comercial"){
    const autorizados=new Set((await query(`SELECT c.id FROM com_conteudos c WHERE c.entidade_id=$1 AND (c.responsavel_id=$2 OR c.criado_por=$2 OR EXISTS(SELECT 1 FROM gov_designacoes g WHERE g.entidade=c.entidade_id AND g.usuario=$2 AND g.funcao=CASE WHEN c.canal='crac_tv' THEN 'crac_tv' ELSE 'marketing' END AND g.revogada IS NULL AND current_date BETWEEN g.inicio AND g.fim))`,[e,u.id])).map(x=>x.id));
    opts.conteudo=opts.conteudo.filter(([id])=>autorizados.has(id));
  }
  const form = (p: Passo, id?: string, versao?: number) => (
    <details key={p.nome}>
      <summary>{p.nome}</summary>
      <Fluxo op="processo" id={id} botao={p.nome}>
        <input type="hidden" name="tipo" value={tipo} />
        <input type="hidden" name="entidade" value={e} />
        <input type="hidden" name="passo" value={p.nome} />
        <input type="hidden" name="versao" value={versao || 0} />
        {campos(p.campos).map((f) => (
          <Campo
            key={f.n} v={f.n==="direito"&&typeof sp.direito==="string"?sp.direito:undefined}
            {...f}
            t={f.t === "csv" ? "file" : f.t}
            o={f.t.startsWith("=") ? f.t.slice(1).split(",") : opts[f.t]}
          />
        ))}
        {sensivel(m, p) && (
          <>
            <Campo n="senha" t="password" l="Senha pessoal" />
            <Campo n="otp" l="Código do autenticador" />
          </>
        )}
      </Fluxo>
    </details>
  );
  const rotina =
    tipo === "regularidade"
      ? await query(
          "SELECT * FROM gov_rotinas WHERE entidade=$1 AND rotina='certidoes' ORDER BY executada DESC LIMIT 1",
          [e],
        )
      : [];
  const url = "?entidade=" + e + "&tipo=" + tipo;
  return (
    <main className="stack dossies">
      <PageHead titulo={sp.tipo?m.nome:"Processos e autorizações"} kicker={ent.nome_curto + " · Governança"} />
      <nav className="seletor-entidade" aria-label="Entidade">
        {es.map((a) => (
          <Link
            key={a.id}
            aria-current={a.id === e ? "true" : undefined}
            href={"?entidade=" + a.id + "&tipo=" + tipo}
          >
            {a.nome_curto}
          </Link>
        ))}
      </nav>
      <details className="menu-processos" open={!sp.tipo}>
        <summary>Processos disponíveis ({permitidos.length})</summary>
        <div className="lista-processos">
          {permitidos.map(([k, v]) => (
            <Link
              key={k}
              aria-current={k === tipo ? "page" : undefined}
              href={"?entidade=" + e + "&tipo=" + k}
            >
              {v.nome}
            </Link>
          ))}
        </div>
      </details>
      <section className="card nova-acao">{!sp.tipo&&<h2>{m.nome}</h2>}
        <p>{m.texto}</p>
        {m.rota && <Link href={m.rota}>Abrir módulo de origem</Link>}
        {tipo === "urgencia" && (
          <>
            <p>
              {[
                process.env.SEGURADORA_TELEFONE,
                process.env.ASSISTENCIA_TELEFONE,
              ].map((v, i) =>
                v && /^\+?\d+$/.test(v) ? (
                  <a key={i} href={"tel:" + v}>
                    {i ? " Assistência " : " Seguradora "}
                    {v}
                  </a>
                ) : (
                  <span key={i}>
                    {i ? " Assistência" : " Seguradora"} sem contato
                    configurado.{" "}
                  </span>
                ),
              )}
            </p>
            <p>Confirme a elegibilidade da rubrica e os compromissos em <Link href="/financeiro/fontes">Fontes e termos</Link>. O saldo da conta pode atender a outros objetos.</p>
            {(
              await query(
                "SELECT f.nome,f.restricoes,b.nome conta,b.conciliado,b.atualizado,b.pendentes,coalesce((SELECT sum(CASE WHEN m.tipo IN ('liberacao','rendimento') THEN m.valor ELSE -m.valor END) FROM fin_movimento_fonte m WHERE m.fonte_id=f.id),0) caixa FROM fin_fontes f JOIN fin_caixa_contas b ON b.id=f.conta_id AND b.entidade_id=f.entidade_id WHERE f.entidade_id=$1 AND f.status='ativa' AND current_date BETWEEN f.inicio AND f.fim AND b.ativo",
                [e],
              )
            ).map((f, i) => (
              <p key={i}>
                <strong>{f.nome} · {moeda(+f.caixa)} vinculados</strong><br/>{f.conta} · Saldo conciliado {f.conciliado==null?"pendente":moeda(+f.conciliado)} · {f.pendentes} linhas pendentes · {f.atualizado?.toLocaleDateString("pt-BR")??"Sem extrato"}<br/>{f.restricoes}
              </p>
            ))}
          </>
        )}
        {m.passos
          .filter((p) => !p.de && inclui(p.perfis, u.perfil))
          .map((p) => form(p))}
      </section>
      {tipo === "regularidade" && (
        <p>
          Última verificação local de vencimentos ·{" "}
          {rotina[0]?.executada.toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          }) ?? "sem execução registrada"}
          . A consulta aos órgãos continua manual.
        </p>
      )}
      {tipo === "integracao" && (
        <Integracoes e={e} admin={u.perfil === "admin"} />
      )}
      <section className="card">
        <h2>
          {sp.id ? (
            <Link href={url}>Voltar à fila</Link>
          ) : (
            "Protocolos · " + rows.length
          )}
        </h2>
        {!rows.length && (
          <p>Nenhum protocolo disponível para esta entidade e perfil.</p>
        )}
        {tipo==="entrevista"&&<form className="toolbar" method="get">
            <input type="hidden" name="entidade" value={e}/><input type="hidden" name="tipo" value="entrevista"/>
            <input name="busca" aria-label="Atleta ou assunto" placeholder="Atleta ou assunto" defaultValue={busca} maxLength={120}/>
            <button className="btn">Pesquisar</button><Link href={url}>Limpar</Link>
          </form>}
          {busca&&!filtradas.length&&<p>Nenhum informe encontrado.</p>}
          <Acervo lista nome="protocolos">{filtradas.map((x) => (
          <details open={!!sp.id} key={x.id}>
            <summary>
              {x.dados.objeto || x.id.slice(0, 8)} ·{" "}
              {tipo === "regularidade" ? situacaoCertidao(x.dados) : x.estado} ·
              v{x.versao}{" "}
              {x.dados.validade && x.dados.validade < hoje()
                ? " · vencido"
                : ""}
            </summary>
            {tipo==="entrevista"&&x.estado==="liberado"&&<p>{x.dados.validade<hoje()?"Informe vencido. Atualize antes da entrevista.":x.dados.rascunho} · {x.dados.fonte}</p>}
            <Link href={url + "&id=" + x.id}>Protocolo {x.id.slice(0, 8)}</Link>
            <p>
              Atualizado em{" "}
              {x.atualizado.toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              })}
            </p>
            <Fluxo op="lido" id={x.id} botao="Registrar ciência">
              <input type="hidden" name="versao" value={x.versao} />
            </Fluxo>
            {ler && tipo === "minutas" && (
              <a href={"/api/minutas?id=" + x.id}>
                Baixar minutas em Word e manifesto
              </a>
            )}
            {ler && ["pacote", "reembolso"].includes(tipo) && (
              <a href={"/api/processos?id=" + x.id}>
                {tipo === "pacote"
                  ? " Proposta em PDF"
                  : " Dossiê interno em ZIP"}
              </a>
            )}
            {tipo === "imprensa" && x.estado === "aprovado" && (
              <a href={"/api/imprensa?id=" + x.id}> Ficha de imprensa em PDF</a>
            )}
            {tipo === "delegacao" && x.estado === "aprovada" && (
              <a href={"/api/escalacao?id=" + x.id}>
                {" "}
                PDF interno da escalação
              </a>
            )}
            {tipo === "prestacao" && (
              <p>
                <a href={"/api/prestacao?id=" + x.id}>Dossiê interno</a> ·{" "}
                <a href={"/api/prestacao?publico=1&id=" + x.id}>
                  Prévia de transparência
                </a>
              </p>
            )}
            <dl className="camposFluxo">
              {Object.entries<string>(x.dados)
                .filter(
                  ([k]) =>
                    !["indice", "relacao"].includes(k) && !(tipo==="entrevista"&&k==="rascunho") &&
                    (k !== "interno" || u.perfil === "admin"),
                )
                .map(([k, v]) => {
                  const f = defs.find((a) => a.n === k);
                  return (
                    <div key={k}>
                      <dt>{f?.l || k}</dt>
                      <dd
                        style={{
                          margin: 0,
                          fontWeight: 600,
                          whiteSpace: "pre-line",
                        }}
                      >
                        {f?.t === "file" ? (
                          <a href={link(v, u)}>Consultar original</a>
                        ) : f?.t === "date" ? (
                          data(v)
                        ) : (
                          opts[f?.t || ""]?.find((o) => o[0] === v)?.[1] || v
                        )}
                      </dd>
                    </div>
                  );
                })}
            </dl>
            {x.dados.requisicao && (
              <Link href={"/compras/requisicoes/" + x.dados.requisicao}>
                Revisar requisição
              </Link>
            )}
            {x.dados.titulo && ler && (
              <Link href={"/financeiro/titulos/" + x.dados.titulo}>
                Consultar título e baixas
              </Link>
            )}
            <details>
              <summary>Histórico de decisões</summary>
              {logs
                .filter((g) => g.alvo === x.id)
                .map((g) => (
                  <p key={g.id}>
                    {g.criado.toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    })}{" "}
                    · {g.nome} · {g.acao} · {g.dados.d?.parecer}
                  </p>
                ))}
            </details>
            {m.passos
              .filter(
                (p) =>
                  inclui(p.de, x.estado) &&
                  inclui(p.perfis, u.perfil) &&
                  (!p.indep || x.autor !== u.id),
              )
              .map((p) => form(p, x.id, x.versao))}
          </details>
        ))}</Acervo>
      </section>
    </main>
  );
}
