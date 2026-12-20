import { notFound } from "next/navigation";
import Link from "next/link";
import { exigirLogin } from "@/server/auth";
import { entidadesDoUsuario } from "@/server/entidades";
import { query } from "@/server/db";
import { piloto, fim } from "@/server/governanca/piloto";
import { hoje } from "@/server/governanca/base";
import { podeFis } from "@/server/fisiologia/comum";
import { Painel } from "./painel";
export default async function Page() {
  const u = await exigirLogin(),
    op = ["executivo", "admin"].includes(u.perfil),
    fis =
      ["saude", "fisiologia", "admin"].includes(u.perfil) &&
      podeFis(u, "importar");
  if ((!op && !fis) || u.trocar_senha) notFound();
  const es = await entidadesDoUsuario(u);
  const ids = es.map((e) => e.id);
  const liberados = await query(
    "SELECT entidade FROM gov_processos WHERE entidade=ANY($1::uuid[]) AND tipo='integracao' AND estado='apto para teste' AND dados->>'canal'=$2",
    [ids, piloto],
  );
  const rows = await query(
    "SELECT i.id,i.canal,i.versao,i.resultado->>'data' dia,i.resultado->>'quantidade' n,e.nome_curto FROM gov_importacoes i JOIN entidades e ON e.id=i.entidade WHERE i.entidade=ANY($1::uuid[]) AND i.canal=ANY($2::text[]) ORDER BY i.criado DESC LIMIT 8",
    [
      ids,
      [
        ...(op ? ["piloto-escalacao", "piloto-imprensa"] : []),
        ...(fis ? ["piloto-fisiologia"] : []),
      ],
    ],
  );
  return (
    <main className="stack">
      <h1>Piloto de operação esportiva</h1>
      <p>
        Até 31/03/2027 · Conexão externa pendente. A conferência local guarda o
        resumo e a identificação do lote. A escalação oficial e os prontuários
        permanecem inalterados.
      </p>
      <section className="card stack">
        <h2>Conferência por partida</h2>
        {es.map((e) => (
          <p key={e.id}>
            {e.nome_curto} ·{" "}
            {liberados.some((x) => x.entidade === e.id)
              ? "Teste autorizado"
              : "Aguardando autorização"}
          </p>
        ))}
        {hoje() > fim ? (
          <p>Período encerrado.</p>
        ) : (
          liberados.length > 0 && <Painel />
        )}
        {u.perfil === "admin" && (
          <Link href="/processos?tipo=integracao">
            Acessar o catálogo de integrações
          </Link>
        )}
        {op && <Link href="/operacao">Agenda de partidas</Link>}
        {fis && <Link href="/fisiologia">Fisiologia</Link>}
        <Link href="/processos?tipo=sugestao">
          Registrar melhoria observada
        </Link>
      </section>
      <section className="card stack">
        <h2>Últimas conferências</h2>
        {!rows.length && <p>Nenhum lote conferido.</p>}
        {rows.map((x) => (
          <p key={x.id}>
            {x.nome_curto} · {x.dia} · {x.canal} · revisão {x.versao} · {x.n}{" "}
            registros
          </p>
        ))}
      </section>
    </main>
  );
}
