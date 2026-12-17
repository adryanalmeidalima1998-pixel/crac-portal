'use client'
// Desenho do mapa de dor (frente e costas) e lista das regiões.
// Estilos inline para funcionar igual em qualquer tema do portal.
import { CORPO_PATH, CABECA_PATH, posicao, corDoPonto, zona } from '@/lib/saude/mapa-dor.mjs'

const ORIGEM = { questionario: 'questionário', dm: 'DM', teste: 'teste' }
const dia = iso => iso ? iso.split('-').reverse().join('/') : '—'

function Vista({ titulo, vista, pontos }) {
  const meus = pontos.map(p => ({ p, pos: posicao(p.zona, p.lado) })).filter(x => x.pos && x.pos.view === vista)
  return (
    <figure style={{ margin: 0, textAlign: 'center' }}>
      <svg viewBox="0 0 100 205" width="150" height="308" style={{ width: 150, height: 308, maxWidth: "none", display: "block" }} role="img" aria-label={`Mapa de dor, vista de ${titulo.toLowerCase()}`}>
        <path d={CORPO_PATH} fill="#dbe5eb" stroke="#95aab7" strokeWidth="0.6" />
        <path d={CABECA_PATH} fill="#dbe5eb" stroke="#95aab7" strokeWidth="0.6" />
        {meus.map(({ p, pos }, i) => {
          const r = Math.min(7, 2.6 + p.contagem * 0.8)
          return (
            <g key={i}>
              <circle cx={pos.x} cy={pos.y} r={r} fill={corDoPonto(p)} fillOpacity="0.85" stroke={pos.semLado ? '#475569' : '#fff'} strokeDasharray={pos.semLado ? '1.5 1' : undefined} strokeWidth="0.7">
                <title>{`${p.rotulo}: ${p.contagem} relato(s)${p.intensidade ? `, intensidade máx. ${p.intensidade}` : ''}, último em ${dia(p.ultimo)}`}</title>
              </circle>
              <text x={pos.x} y={pos.y + 1.4} textAnchor="middle" fontSize="4" fontWeight="700" fill="#111827">{p.contagem}</text>
            </g>
          )
        })}
      </svg>
      <figcaption style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '.08em' }}>{titulo}</figcaption>
    </figure>
  )
}

export default function MapaDorCorpo({ agregado, dias = 60, vazio = 'Nenhum relato de dor no período.' }) {
  const pontos = agregado?.pontos || []
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', gap: 12 }}>
          <Vista titulo="Frente" vista="front" pontos={pontos} />
          <Vista titulo="Costas" vista="back" pontos={pontos} />
        </div>
        <div style={{ flex: '1 1 260px', minWidth: 240 }}>
          <p style={{ fontSize: 12, color: '#475569', margin: '0 0 8px' }}>
            Últimos {dias} dias · {agregado?.relatos || 0} relato(s) · {agregado?.diasComDor || 0} dia(s) com dor. O lado é o do atleta.
          </p>
          {!pontos.length && <p style={{ fontSize: 13, color: '#16a34a', fontWeight: 600 }}>{vazio}</p>}
          {pontos.length > 0 && (
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: '#64748b' }}>
                  <th style={{ padding: '4px 6px' }}>Região</th><th style={{ padding: '4px 6px' }}>Relatos</th><th style={{ padding: '4px 6px' }}>Intens. máx.</th><th style={{ padding: '4px 6px' }}>Último</th><th style={{ padding: '4px 6px' }}>Origem</th>
                </tr>
              </thead>
              <tbody>
                {pontos.map((p, i) => (
                  <tr key={i} style={{ borderTop: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '5px 6px', fontWeight: 600 }}><span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 9, background: corDoPonto(p), marginRight: 6 }} />{p.rotulo}{p.lado === null && !zona(p.zona)?.central ? ' (lado não informado)' : ''}</td>
                    <td style={{ padding: '5px 6px' }}>{p.contagem}</td>
                    <td style={{ padding: '5px 6px' }}>{p.intensidade ?? '—'}</td>
                    <td style={{ padding: '5px 6px' }}>{dia(p.ultimo)}</td>
                    <td style={{ padding: '5px 6px', color: '#64748b' }}>{Object.entries(p.origens).map(([k, n]) => `${ORIGEM[k] || k} ${n}`).join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {agregado?.naoMapeados?.length > 0 && (
            <p style={{ fontSize: 11, color: '#92400e', marginTop: 8 }}>
              Sem região no desenho: {agregado.naoMapeados.map(n => `${n.rotulo} (${n.contagem})`).join(', ')}.
            </p>
          )}
          <p style={{ fontSize: 11, color: '#64748b', marginTop: 8 }}>Cor: amarelo leve · laranja moderado · vermelho intenso (pela intensidade relatada ou, sem ela, pela frequência). Tamanho do ponto = número de relatos.</p>
        </div>
      </div>
    </div>
  )
}
