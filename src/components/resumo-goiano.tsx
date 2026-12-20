import Link from "next/link";
import { type Usuario } from "@/server/auth";
import { referenciaGoiano } from "@/server/previsao";
import { apurar, moedaCent } from "@/lib/previsao";
import s from "./resumo-goiano.module.css";

export async function ResumoGoiano({
  usuario,
  ano,
  entidade,
  centros = false,
}: {
  usuario: Usuario;
  ano: number;
  entidade?: string | null;
  centros?: boolean;
}) {
  if (ano !== 2027) return null;
  const ref = await referenciaGoiano(usuario);
  if (!ref || (entidade && ref.entidade !== entidade)) return null;
  const p = ref.dados;
  const r = apurar(p);
  const parcial = p.meses.length > 0;
  const perc = Math.round((100 * r.total) / p.referencia);
  const completo = r.margem !== null;
  return (
    <section className={s.plano} aria-label="Previsão do Goiano 2027">
      <div className={s.cab}>
        <h2>Goiano 2027</h2>
        <span>
          {!ref.versao
            ? "Referência inicial"
            : completo
              ? "Previsão conferida"
              : "Previsão em revisão"}
        </span>
      </div>
      <div className={s.grade}>
        <div>
          <span>Previsão da Presidência</span>
          <strong>{moedaCent(p.referencia)}</strong>
          <small>Referência global · sem efeito no caixa</small>
        </div>
        <div>
          <span>{parcial ? "Custos informados" : "Projeção da folha"}</span>
          <strong>{parcial ? moedaCent(r.total) : "Pendente"}</strong>
          <small>
            {parcial
              ? p.meses.length +
                " mês(es) · " +
                (p.meses.some((m) => m.encargos === null)
                  ? "encargos a conferir"
                  : "encargos informados")
              : "Nenhum mês vinculado à previsão"}
          </small>
        </div>
        <div>
          <span>{completo ? "Margem projetada" : "Parcela estimada"}</span>
          {parcial ? (
            <>
              <strong>
                {r.margem !== null ? moedaCent(r.margem) : perc + "%"}
              </strong>
              <progress
                aria-label="Percentual dos custos sobre a previsão"
                max={100}
                value={Math.min(100, perc)}
              />
            </>
          ) : (
            <small>
              Vincule a folha para comparar os custos com a previsão.
            </small>
          )}
        </div>
      </div>
      <div className={s.acoes}>
        <Link className="btn btn-dark" href="/goiano">
          {ref.versao ? "Abrir orçamento" : "Consultar previsão"}
        </Link>
        {ref.versao > 0 && (
          <Link href="/goiano#folha">
            {parcial ? "Conferir folha" : "Importar folha"}
          </Link>
        )}
        {!centros && (
          <Link href="/financeiro/orcamento?temporada=2027">
            Por centro de custo
          </Link>
        )}
        <Link href="/comercial/propriedades">Propriedades e TV</Link>
      </div>
    </section>
  );
}
