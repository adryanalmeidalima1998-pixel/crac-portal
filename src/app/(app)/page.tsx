import { acessaPerfil } from "@/server/perfil-atleta";
import { temOperacao } from "@/lib/futebol/operacao";
import Link from "next/link";
import { ICONES } from "@/components/icones";
import { modulosDo } from "@/lib/modulos";
import { exigirLogin } from "@/server/auth";
import { minhasPendencias } from "@/server/pendencias";

export const metadata = { title: "Início" };

/** Tela inicial: módulos que o perfil acessa e as pendências dele. */
export default async function Inicio() {
  const u = await exigirLogin();
  const modulos = modulosDo(u.perfil);
  const pendencias = await minhasPendencias(u);
  const porModulo = new Map<string, number>();
  for (const p of pendencias) if (p.nivel !== "atencao") porModulo.set(p.modulo, (porModulo.get(p.modulo) ?? 0) + p.qtd);
  const primeiro = u.nome.split(" ")[0];
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Olá, {primeiro}</h1>
          <p className="page-kicker">Portal de Gestão do CRAC</p>
          {acessaPerfil(u.perfil) && <Link className="btn" href="/atletas">Atletas do clube</Link>}
          {temOperacao(u.perfil) && <Link className="btn btn-ghost" href="/operacoes">Operação das partidas</Link>}
        </div>
      </div>

      {modulos.length === 0 ? (
        <div className="card">
          <p>Seu acesso está ativo, mas ainda não há módulos liberados para o seu perfil.</p>
          <p className="small muted" style={{ marginTop: 6 }}>Quando a sua área estiver pronta, ela aparece aqui.</p>
        </div>
      ) : (
        <section aria-labelledby="t-modulos">
          <h2 id="t-modulos" className="secao-titulo">Módulos</h2>
          <div className="modulos">
            {modulos.map((m) => {
              const Ico = ICONES[m.icone];
              const n = porModulo.get(m.nome) ?? 0;
              return (
                <Link key={m.id} href={m.inicio} className={`modulo-card ${m.implantacao ? "implantacao" : ""}`}>
                  <span className="modulo-ico"><Ico aria-hidden /></span>
                  <span className="modulo-nome">{m.nome}</span>
                  <span className="modulo-desc">{m.descricao}</span>
                  <span className="modulo-rodape">
                    {m.implantacao ? <span className="badge badge-muted">Em implantação</span> : <span className="badge badge-ok">Ativo</span>}
                    {n > 0 && <span className="badge badge-alerta">{n} pendência{n > 1 ? "s" : ""}</span>}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section id="pendencias" aria-labelledby="t-pend" style={{ marginTop: 26 }}>
        <h2 id="t-pend" className="secao-titulo">Minhas pendências</h2>
        {pendencias.length === 0 ? (
          <div className="empty"><strong>Nada pendente</strong><span className="small">Quando algo pedir sua ação, aparece aqui e no sino do cabeçalho.</span></div>
        ) : (
          <ul className="pend-lista">
            {pendencias.map((p) => (
              <li key={p.id}>
                <Link href={p.href} className={`pend pend-${p.nivel}`}>
                  <span className="pend-modulo">{p.modulo}</span>
                  <strong>{p.titulo}</strong>
                  <span className="small muted">{p.detalhe}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
