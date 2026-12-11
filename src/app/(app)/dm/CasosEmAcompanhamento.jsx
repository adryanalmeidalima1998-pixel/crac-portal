import { AtletaLink } from "@/components/atleta-link"

const fmt = iso => iso ? new Date(String(iso).slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR') : null

export default function CasosEmAcompanhamento({ casos, getPhotoUrl, onRegistrar }) {
  if (!casos.length) return null
  return (
    <section aria-label="Casos em acompanhamento" className="space-y-2">
      <h3 className="text-[14px] font-semibold text-[#0A1912]">Casos em acompanhamento ({casos.length})</h3>
      <div className="space-y-2">
        {casos.map(c => {
          const foto = getPhotoUrl(c.atleta_id)
          const data = c.data_entrada ? `Entrada em ${fmt(c.data_entrada)}`
            : c.data_lesao ? `Lesão em ${fmt(c.data_lesao)}`
            : c.criado_em ? `Cadastrado em ${fmt(c.criado_em)}` : null
          return (
            <div key={c.id} className="flex flex-wrap items-start gap-3 rounded-xl border border-[var(--gfc-border)] bg-white px-4 py-3">
              <span className="grid h-10 w-10 flex-shrink-0 place-items-center overflow-hidden rounded-full bg-[#EEF2EF]">
                {foto ? <img src={foto} alt="" className="h-full w-full object-cover object-top" /> : <span className="text-xs font-semibold">{c.jogador.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}</span>}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-[#0A1912]"><AtletaLink id={c.atleta_id}>{c.jogador}</AtletaLink> <span className="ml-2 rounded bg-[#EEF2EF] px-2 py-0.5 text-[11px]">{c.status}</span></p>
                <p className="mt-1 text-[13px] text-[#15211B]">{c.hd_texto || c.diagnostico || 'Sem diagnóstico informado'}</p>
                {c.conduta && <p className="mt-1 text-[12px] text-[var(--gfc-text-2)]">{c.conduta}</p>}
                {c.observacoes && <p className="mt-1 text-[12px] text-[var(--gfc-text-2)]">{c.observacoes}</p>}
                {data && <p className="mt-1 text-[11.5px] text-[var(--gfc-text-2)]">{data}{c.previsao_retorno ? ` · Retorno previsto: ${fmt(c.previsao_retorno)}` : ''}</p>}
              </div>
              {onRegistrar && <button onClick={() => onRegistrar(c)} className="rounded-lg border border-[var(--gfc-border)] bg-white px-3 py-2 text-[12px] font-semibold hover:border-green-500">Registrar atendimento</button>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
