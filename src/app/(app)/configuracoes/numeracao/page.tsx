import { Acervo } from "@/components/acervo";
import { FormCfg } from "@/components/config-forms";
import { PageHead } from "@/components/ui";
import { exigirConfig } from "@/server/auth";
import { numeracao } from "@/server/configuracao";

export const metadata = { title: "Numeração de documentos" };

/** Sequência de cada tipo de documento por ano. Só avança (para continuar uma numeração antiga); nunca volta. */
export default async function Numeracao() {
  const u = await exigirConfig("numeracao");
  const lista = await numeracao(u);
  return (
    <>
      <PageHead titulo="Numeração de documentos" kicker="Prefixo, ano e último número usado em cada tipo de documento" />
      <p className="alert alert-info" style={{ marginBottom: 14 }}>Cada documento recebe o próximo número da sua sequência no momento em que é gravado, dentro da mesma transação: não há número repetido nem pulado por envio duplo. Avançar serve para continuar a numeração de um controle anterior; voltar não é permitido.</p>
      <div className="card table-wrap">
        <Acervo><table>
          <thead><tr><th>Documento</th><th>Prefixo</th><th>Ano</th><th className="num">Último</th><th>Próximo</th><th>Avançar para</th></tr></thead>
          <tbody>
            {lista.map((n) => (
              <tr key={`${n.prefixo}-${n.ano}`}>
                <td>{n.nome}</td><td><code>{n.prefixo}</code></td><td>{n.ano || "sem ano"}</td><td className="num">{n.ultimo}</td><td><code>{n.proximo}</code></td>
                <td>
                  <FormCfg campos={{ acao: "numeracao", prefixo: n.prefixo, ano: String(n.ano) }} rotulo="Avançar" inline>
                    <input name="ultimo" inputMode="numeric" required placeholder={String(n.ultimo + 1)} style={{ width: 90 }} aria-label="Último número" />
                    <input name="motivo" required minLength={5} maxLength={200} placeholder="Motivo" aria-label="Motivo" />
                  </FormCfg>
                </td>
              </tr>
            ))}
          </tbody>
        </table></Acervo>
      </div>
    </>
  );
}
