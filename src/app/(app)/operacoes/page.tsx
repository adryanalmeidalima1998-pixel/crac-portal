import Link from "next/link";
import { PageHead } from "@/components/ui";
import { exigirLogin } from "@/server/auth";
import { jogosOperacionais } from "@/server/futebol/operacao";
import { data } from "@/lib/format";
export default async function Page() {
  const jogos = await jogosOperacionais(await exigirLogin());
  return (
    <>
      <PageHead titulo="Operação das partidas" kicker="Futebol" />
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Partida</th>
              <th>Data</th>
              <th>Competição</th>
              <th>Local</th>
            </tr>
          </thead>
          <tbody>
            {jogos.map((j) => (
              <tr key={j.id}>
                <td>
                  <Link href={"/operacoes/" + j.id}>
                    {j.equipe} x {j.adversario}
                  </Link>
                </td>
                <td>
                  {data(j.dia)} · {j.horario ?? "A definir"}
                </td>
                <td>{j.competicao}</td>
                <td>{j.local ?? j.mando}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!jogos.length && <p>Nenhuma partida disponível para seu perfil.</p>}
      </div>
    </>
  );
}
