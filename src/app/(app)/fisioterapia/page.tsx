import { GuiaSetor } from "@/components/guia-setor";
import { BoletimFisio } from "@/components/boletim-fisio";
import { boletim } from "@/server/saude/boletim";
import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { exigirLogin } from "@/server/auth";
import {
  atendimento,
  atletasFisio,
  meusRegistros,
  tiposFisio,
} from "@/server/saude/fisio";
import { hojeBR } from "@/lib/periodo";
async function gravar(f: FormData) {
  "use server";
  const u = await exigirLogin();
  const ok = await atendimento(u, f).catch(() => false);
  redirect("/fisioterapia?registro=" + (ok ? "salvo" : "revisar"));
}
export default async function Fisio({
  searchParams,
}: {
  searchParams: Promise<{ registro?: string }>;
}) {
  const u = await exigirLogin();
  if (u.perfil !== "fisioterapia") notFound();
  const pessoas = await atletasFisio(u),
    historico = await meusRegistros(u),
    hoje = hojeBR().iso,
    { registro } = await searchParams;
  return (
    <div className="stack" style={{ maxWidth: 780, margin: "auto" }}>
      <h1>Fisioterapia</h1>
      <GuiaSetor perfil={u.perfil}/>
      {registro && (
        <p role="status">
          {registro === "salvo"
            ? "Atendimento registrado."
            : "Não foi possível gravar. Confira a equipe, a data e os últimos registros."}
        </p>
      )}
      {!pessoas.length ? (
        <p>
          Nenhum atleta vinculado. Solicite ao administrador a revisão da sua
          equipe.
        </p>
      ) : (
        <form action={gravar} className="card stack">
          <input type="hidden" name="protocolo" value={randomUUID()} />
          <label>
            Atleta e equipe
            <select name="pessoa" required defaultValue="">
              <option value="">Selecione o atleta</option>
              {pessoas.map((a) => (
                <option key={a.equipe + a.id} value={a.equipe + "/" + a.id}>
                  {a.nome} · {a.grupo}
                </option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label>
              Data
              <input
                name="dia"
                type="date"
                required
                defaultValue={hoje}
                max={hoje}
              />
            </label>
            <label>
              Turno
              <select name="periodo" required defaultValue="">
                <option value="">Selecionar</option>
                {["Manhã", "Tarde", "Noite"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Atendimento
              <select name="tipo" required defaultValue="">
                <option value="">Selecionar</option>
                {tiposFisio.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          <button className="btn">Registrar atendimento</button>
        </form>
      )}
      <BoletimFisio dados={await boletim(u)} />
      <section className="card stack">
        <h2 id="ultimos">Meus últimos atendimentos</h2>
        {historico.map((r, i) => (
          <p key={i}>
            <b>{r.nome}</b> · {r.tipo} · {r.dia.split("-").reverse().join("/")}{" "}
            · {r.periodo}
          </p>
        ))}
      </section>
    </div>
  );
}
