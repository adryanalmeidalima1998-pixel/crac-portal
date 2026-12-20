import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirLogin } from "@/server/auth";
import { entidadesDoUsuario } from "@/server/entidades";
import { mapa, totais } from "@/server/comercial/onda";
import { Fluxo, Campo } from "@/components/fluxo";
import { moeda } from "@/lib/format";
import { hojeBR } from "@/lib/periodo";
import s from "./mapa.module.css";
const reais = (c: number) => moeda(c / 100);
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const u = await exigirLogin();
  if (
    !["comercial", "presidencia", "admin", "financeiro"].includes(u.perfil) ||
    u.trocar_senha
  )
    notFound();
  const es = await entidadesDoUsuario(u),
    p = await searchParams;
  if (!es.length) return <p>Vincule uma entidade ativa ao perfil.</p>;
  const e = es.find((x) => x.id === (p.entidade || es[0].id));
  if (!e) notFound();
  const todos = await mapa(u, e.id),
    t = totais(todos),
    tv = p.canal === "TV",
    base = todos.filter((x) => (x.dados.canal === "CRAC TV") === tv);
  const estadio = todos.filter((x) => x.dados.canal === "Estádio");
  const tabela = estadio.reduce((sum, x) => sum + x.dados.normal, 0);
  const campanha = estadio.reduce((sum, x) => sum + (x.dados.campanha ?? 0), 0);
  const omitido = estadio
    .filter((x) => /^OA-0(3[4-9]|4[01])$/.test(x.dados.codigo))
    .reduce((sum, x) => sum + (x.dados.campanha ?? 0), 0);
  const busca = String(p.q || "")
    .toLowerCase()
    .slice(0, 100);
  const lista = base.filter(
    (x) =>
      (!p.grupo || p.grupo === x.dados.grupo) &&
      (!p.situacao ||
        (p.situacao === "permuta" ? x.permuta : x.estado === p.situacao)) &&
      [x.dados.codigo, x.dados.descricao, x.parceiro, x.responsavel, x.numero]
        .join(" ")
        .toLowerCase()
        .includes(busca),
  );
  const pag = Math.min(
    Math.ceil(lista.length / 9) || 1,
    Math.max(1, parseInt(p.pag) || 1),
  );
  const url = (n: number) =>
    "?" + new URLSearchParams({ ...p, pag: String(n) });
  const ativa = hojeBR().iso >= "2026-12-18" && hojeBR().iso <= "2026-12-31";
  const proc = "/processos?entidade=" + e.id + "&tipo=";
  return (
    <main className={s.wrap}>
      <div className={s.line}>
        <h1>Propriedades e cotas</h1>
        <Link href="/comercial">Painel comercial</Link>
      </div>
      <div className={s.line}>
        <nav>
          {es.map((a) => (
            <Link
              key={a.id}
              aria-current={e.id === a.id ? "page" : undefined}
              href={"?entidade=" + a.id}
            >
              {a.nome_curto}
            </Link>
          ))}
        </nav>
        <span>Goiano 2027 · Onda Azul</span>
      </div>
      {todos.length > 0 && (
        <>
          <section
            className={s.sums}
            aria-label="Valores de todos os contratos da campanha"
          >
            {[
              ["Contratado", t.bruto],
              ["Permuta pactuada", t.troca],
              ["Entregas conferidas", t.bens],
              ["Baixas em dinheiro", t.recebido],
            ].map(([l, v]) => (
              <div key={l}>
                <small>{l}</small>
                <strong>{reais(Number(v))}</strong>
              </div>
            ))}
          </section>
          <details className="card">
            <summary>
              Condições e divergências · 18 a 31/12/2026{" "}
              {ativa ? "" : "· fora da campanha"}
            </summary>
            <p>
              Os {estadio.length} itens somam {reais(tabela)} na tabela normal e{" "}
              {reais(campanha)} na campanha. As metas somam{" "}
              {reais(campanha - omitido)}. Diferença de {reais(omitido)}. A
              célula I15 exclui as linhas 38 a 45 da Rua Araguaia. Confira as
              quantidades agrupadas e a disponibilidade física antes de
              negociar.
            </p>
            <p>
              Produção por conta do parceiro. Nos muros, confirme a taxa de
              pintura à parte. Confira a vigência da minuta com o Jurídico.
              Permuta de até 60% sujeita a aprovação, necessidade e entregas.
            </p>
            <p>
              CRAC TV · 30% em novas assinaturas e renovações ou 50% no anual no
              cartão de crédito. Confirme a elegibilidade e o nome do plano na
              minuta antes de cotar. Nenhum desconto é acumulado
              automaticamente.
            </p>
            <p>
              Sócio-torcedor · 25% em adesões e renovações. Store · linha 2026
              com 50% no cartão ou 60% no Pix à vista.
            </p>
            <p>
              Os totais cobrem todo o catálogo da entidade. Baixas são registros
              do Financeiro, sujeitos à conciliação. Propostas e reservas ficam
              fora do contratado.
            </p>
          </details>
          <div className={s.line}>
            <nav>
              <Link
                aria-current={!tv ? "page" : undefined}
                href={"?entidade=" + e.id}
              >
                Estádio
              </Link>
              <Link
                aria-current={tv ? "page" : undefined}
                href={"?canal=TV&entidade=" + e.id}
              >
                CRAC TV
              </Link>
            </nav>
            <span>
              {base.filter((i) => i.estado === "disponível").length} sem reserva
              · {base.filter((i) => i.estado === "reservado").length} em reserva
              ·{" "}
              {
                base.filter((i) => ["vendido", "entregue"].includes(i.estado))
                  .length
              }{" "}
              vendidas
            </span>
          </div>
          <form className={s.filters}>
            <input type="hidden" name="entidade" value={e.id} />
            <input type="hidden" name="canal" value={tv ? "TV" : "Estádio"} />
            <input
              type="search"
              name="q"
              aria-label="Buscar"
              placeholder="Código, posição, empresa ou vendedor"
              defaultValue={busca}
            />
            <select name="grupo" aria-label="Grupo" defaultValue={p.grupo}>
              <option value="">Todos os grupos</option>
              {Array.from(new Set(base.map((x) => x.dados.grupo))).map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <select
              name="situacao"
              aria-label="Situação"
              defaultValue={p.situacao}
            >
              <option value="">Todos os estados</option>
              {[
                "disponível",
                "reservado",
                "vendido",
                "entregue",
                "permuta",
                "referência",
              ].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            <button className="btn">Filtrar</button>
          </form>
          <div className={s.grid}>
            {lista.slice(9 * (pag - 1), 9 * pag).map((x) => {
              const i = x.dados;
              return (
                <article className="card" key={x.id}>
                  <div className={s.line}>
                    <b>
                      {i.codigo} · {i.grupo}
                    </b>
                    <small>{x.estado}</small>
                  </div>
                  <h2>
                    {i.descricao
                      .toLocaleLowerCase("pt-BR")
                      .replace(/^./, (l) => l.toUpperCase())}
                  </h2>
                  {x.parceiro && (
                    <p>
                      {x.parceiro} · {x.responsavel || "Responsável a definir"}
                    </p>
                  )}
                  {x.numero ? (
                    <>
                      <strong>
                        {x.numero} · {reais(x.bruto)} · {x.validacao}
                      </strong>
                      <p>
                        {x.permuta
                          ? "Permuta " +
                            reais(x.troca) +
                            " · entregue " +
                            reais(x.bens)
                          : "Sem permuta registrada"}
                        <br />
                        Baixado {reais(x.recebido)}
                      </p>
                      {Number(x.recebido) + Number(x.troca) >
                        Number(x.bruto) && (
                        <p role="alert">Conferir valor monetário do título.</p>
                      )}
                    </>
                  ) : (
                    <div>
                      <strong>
                        {reais(ativa && i.campanha ? i.campanha : i.normal)}
                      </strong>{" "}
                      / {i.unidade}
                    </div>
                  )}
                  <details>
                    <summary>Condições e origem</summary>
                    <p>{i.origem}</p>
                    <p>
                      Tabela {reais(i.normal)}
                      {i.campanha ? " · Campanha " + reais(i.campanha) : ""}
                    </p>
                    {i.semestral && i.anual && (
                      <p>
                        Por mês · 6 meses {reais(i.semestral)} · 12 meses{" "}
                        {reais(i.anual)}
                      </p>
                    )}
                    <p>
                      {i.prazo} {i.meio}
                    </p>
                  </details>
                  {x.estado === "referência" && u.perfil === "comercial" && (
                    <details>
                      <summary>Abrir unidade confirmada</summary>
                      <Fluxo op="unidadeTV" id={x.id} botao="Disponibilizar">
                        <input type="hidden" name="entidade" value={e.id} />
                        <Campo n="codigo" l="Código do espaço ou inserção" />
                      </Fluxo>
                    </details>
                  )}
                  {x.pacote && u.perfil !== "admin" && (
                    <Link href={proc + "pacote&id=" + x.pacote}>
                      Consultar reserva e venda
                    </Link>
                  )}
                  {x.estado === "disponível" && u.perfil === "comercial" && (
                    <Link href={proc + "pacote&direito=" + x.id}>
                      Preparar proposta
                    </Link>
                  )}
                  {x.contrato && u.perfil === "financeiro" && (
                    <Link
                      href={
                        proc +
                        "permuta&" +
                        (x.permuta ? "id=" + x.permuta : "direito=" + x.id)
                      }
                    >
                      Permuta e entregas
                    </Link>
                  )}
                </article>
              );
            })}
          </div>
          <div className={s.line}>
            {pag > 1 && <Link href={url(pag - 1)}>Anterior</Link>}
            <span>
              {lista.length} resultados · página {pag} de{" "}
              {Math.ceil(lista.length / 9) || 1}
            </span>
            {pag * 9 < lista.length && <Link href={url(pag + 1)}>Próxima</Link>}
          </div>
        </>
      )}
      {!todos.length && (
        <section className="card">
          <h2>Catálogo pendente · {e.nome_curto}</h2>
          <p>
            Confirme a entidade titular antes de carregar 226 espaços do estádio
            e 27 referências da CRAC TV.
          </p>
          {["admin", "comercial"].includes(u.perfil) && (
            <Fluxo op="onda" botao="Importar catálogo">
              <input type="hidden" name="entidade" value={e.id} />
              <Campo n="arquivo" t="file" l="CRAC_Onda_Azul_2027.json" />
            </Fluxo>
          )}
        </section>
      )}
    </main>
  );
}
