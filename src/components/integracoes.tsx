import { catalogo } from "@/server/governanca/integracoes";
import { query } from "@/server/db";
import { Campo, Fluxo } from "./fluxo";
export async function Integracoes({ e, admin }: { e: string; admin: boolean }) {
  const fila = await query(
    "SELECT canal,versao,estado,tentativas,atualizado,falha FROM gov_importacoes WHERE entidade=$1 ORDER BY atualizado DESC LIMIT 10",
    [e],
  );
  return (
    <section className="card">
      <h2>Canais e procedimentos manuais</h2>
      {catalogo.map(([nome, resp, estado, manual]) => (
        <details key={nome}>
          <summary>
            {nome} · {resp}
          </summary>
          <p>{estado}</p>
          <p>{manual}</p>
        </details>
      ))}
      <h2>Importações de teste</h2>
      {fila.length === 0 && <p>Sem execuções registradas.</p>}
      {fila.map((r, i) => (
        <p key={i}>
          {r.canal} · v{r.versao} · {r.estado} · {r.tentativas} tentativas ·{" "}
          {r.atualizado.toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          })}{" "}
          · {r.falha}
        </p>
      ))}
      {admin && (
        <Fluxo op="ensaio" id={e} botao="Executar ensaio local">
          <Campo
            n="simular"
            l="Lote sintético sem efeito financeiro"
            o={[
              ["falha", "Simular indisponibilidade"],
              ["ler", "Ler ou repetir o mesmo lote"],
            ]}
          />
        </Fluxo>
      )}
    </section>
  );
}
