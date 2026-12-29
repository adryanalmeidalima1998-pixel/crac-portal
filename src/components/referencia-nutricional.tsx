import Link from "next/link";
import { type Usuario } from "@/server/auth";
import { individual, painel, Restricao } from "@/server/nutricao/semana";
import { refeicoes, type Prato } from "@/lib/nutricao/semana";
import { data } from "@/lib/format";
export function Porcao({ p }: { p: Prato }) {
  return (
    <div style={{ fontSize: 14, lineHeight: 1.55 }}>
      {p.itens.map(([item, q], i) => (
        <div key={i}>
          <strong>{item}</strong> · {q}
        </div>
      ))}
    </div>
  );
}
export function Documento({
  tipo,
  id,
  children,
}: {
  tipo: "menu_pdf" | "pro_plano" | "pro_fisio";
  id?: number;
  children: React.ReactNode;
}) {
  return (
    <a
      className="btn btn-ghost btn-sm"
      download
      href={"/api/nutricao/documento?tipo=" + tipo + (id ? "&id=" + id : "")}
    >
      {children}
    </a>
  );
}
const campos = [
  "Altura",
  "Peso",
  "Lateralidade",
  "Último clube",
  "Lesões relatadas",
  "Coxa D",
  "Coxa E",
  "Panturrilha D",
  "Panturrilha E",
];
export async function ReferenciaNutricional({
  u,
  id,
}: {
  u: Usuario;
  id: number;
}) {
  if (!individual(u)) return null;
  const d = await painel(u, id).catch((e) =>
    e instanceof Restricao ? null : undefined,
  );
  if (d === undefined)
    return <p role="alert">Não foi possível consultar os dados da Nutrição.</p>;
  if (!d?.linhas.length) return null;
  const pratos = d.linhas[0].pratos,
    consulta = d.consultas[0];
  if (!pratos && !consulta && !d.anamnese) return null;
  return (
    <section className="card stack" style={{ marginBlock: 14 }}>
      <div className="card-head">
        <h2>Rotina alimentar</h2>
        <Link href="/nutricao/semana">Semana do elenco</Link>
      </div>
      {consulta && (
        <p>
          <strong>Consulta sugerida</strong> em {data(consulta.dia)} · sem
          agendamento neste registro.
        </p>
      )}
      {pratos && (
        <>
          <div>
            <Documento tipo="pro_plano" id={id}>
              Plano individual em PDF
            </Documento>
          </div>
          <p className="muted small">
            A equipe de Nutrição avalia a suplementação individualmente. O
            registro das refeições não gera dispensação.
          </p>
          {pratos.map((p, i) => (
            <details key={i}>
              <summary style={{ cursor: "pointer" }}>
                {p.hora} · {refeicoes[i]}{" "}
                {d.servidos.includes(
                  d.linhas[0].plano + ":" + d.dia + ":" + i,
                ) && " · servida hoje"}
              </summary>
              <Porcao p={p} />
            </details>
          ))}
        </>
      )}
      {d.anamnese && (
        <details>
          <summary style={{ cursor: "pointer" }}>
            Anamnese · recebida em {data(d.anamnese.dia)}
          </summary>
          <dl className="titulo-cab">
            {d.anamnese.dados.map((v, i) => (
              <div key={i}>
                <dt>{campos[i]}</dt>
                <dd>{v || "Sem registro"}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}
