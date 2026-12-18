import { FormGer } from "./gerencial-forms";
import { consultarPrevia } from "@/server/finance/orcamento";
import { one, query } from "@/server/db";
import { idsEntidades } from "@/server/entidades";
import { data, moeda } from "@/lib/format";
import Link from "next/link";
import type { U } from "@/server/governanca/base";
export async function Previa({ u, conta }: { u: U; conta: string }) {
  const p = await consultarPrevia(u, conta);
  const x = await one(
    "SELECT atualizado,pendentes,(SELECT erro FROM fin_previa_extrato WHERE conta=$1 ORDER BY criado DESC LIMIT 1) erro FROM fin_caixa_contas WHERE id=$1",
    [conta],
  );
  return (
    <>
      <p>
        Último extrato importado ·{" "}
        {x?.atualizado?.toLocaleString("pt-BR", {
          timeZone: "America/Sao_Paulo",
        }) ?? "sem importação"}{" "}
        · {x?.pendentes} diferenças abertas
      </p>
      {x?.erro && <p role="alert">{x.erro}</p>}
      {p && (
        <FormGer
          campos={{ acao: "confirmar_extrato", previa: p.id }}
          rotulo="Confirmar importação"
        >
          <strong>
            {p.nome} · {data(p.de)} a {data(p.ate)} · {p.linhas.length}{" "}
            movimentos · {p.repetidas} já existentes
          </strong>
          <details>
            <summary>Conferir movimentos</summary>
            <p style={{ overflowWrap: "anywhere" }}>SHA-256 {p.hash}</p>
            {p.linhas.map((x, i) => (
              <p key={i}>
                {data(x.data)} · {moeda(x.valor)} · {x.identificador}
              </p>
            ))}
          </details>
        </FormGer>
      )}
    </>
  );
}
export async function FilaBanco({ u }: { u: U }) {
  if (!["admin", "financeiro", "presidencia"].includes(u.perfil)) return null;
  const r = await query(
    "SELECT a.id,a.valor,a.estado,t.numero,t.id titulo,p.nome FROM fin_autorizacoes a JOIN fin_parcelas b ON b.id=a.parcela JOIN fin_titulos t ON t.id=b.titulo_id JOIN parceiros p ON p.id=t.parceiro_id WHERE t.entidade_id=ANY($1::uuid[]) AND a.estado IN ('pendente','autorizada') ORDER BY b.vencimento",
    [await idsEntidades(u)],
  );
  return r.length ? (
    <section className="card">
      <h2>Pagamentos em análise e execução</h2>
      {r.map((x) => (
        <p key={x.id}>
          <Link href={"/financeiro/tesouraria?titulo=" + x.titulo}>
            {x.numero} · {x.nome} · {moeda(+x.valor)} ·{" "}
            {x.estado === "pendente" ? "aguarda autorização" : "aguarda baixa"}
          </Link>
        </p>
      ))}
    </section>
  ) : null;
}
