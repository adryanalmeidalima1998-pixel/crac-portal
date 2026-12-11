'use client'
import { useState } from 'react'
import { EnvioFotos, juntarFotos } from './EnvioFotos'
import { normName } from '@/lib/fisiologia/nomes'

export function GaleriaFotos({ iniciais }) {
  const [fotos, setFotos] = useState(iniciais)
  const [busca, setBusca] = useState('')
  const termo = normName(busca)
  const visiveis = fotos.filter(f => normName(f.canonical_name).includes(termo) || normName(f.filename).includes(termo))

  return (
    <>
      <section className="card stack" aria-label="Enviar fotos">
        <EnvioFotos aoIniciar={() => setBusca('')} aoReceber={novas => setFotos(antigas => juntarFotos(novas, antigas))} />
        <p className="small muted">As fotos ficam disponíveis no seletor do Cadastro do Elenco.</p>
      </section>

      <section className="card stack" aria-labelledby="titulo-galeria">
        <div className="card-head">
          <h2 id="titulo-galeria">Galeria</h2>
          <span className="small muted">{visiveis.length} de {fotos.length} fotos</span>
        </div>
        <label>Buscar por arquivo ou nome
          <input type="search" value={busca} onChange={e => setBusca(e.target.value)} />
        </label>
        {visiveis.length > 0 ? (
          <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(136px, 100%), 1fr))', gap: 12, listStyle: 'none', padding: 0, margin: 0 }}>
            {visiveis.map(foto => (
              <li key={foto.id} style={{ minWidth: 0, overflow: 'hidden', border: '1px solid var(--line)', borderRadius: 10 }}>
                <img src={foto.url} alt="" loading="lazy"
                  style={{ display: 'block', width: '100%', aspectRatio: '1 / 1', objectFit: 'contain', background: 'var(--canvas)' }} />
                <p className="small" style={{ padding: '8px 10px', overflowWrap: 'anywhere' }}>{foto.filename || foto.canonical_name}</p>
              </li>
            ))}
          </ul>
        ) : <p className="small muted">{fotos.length ? "Nenhuma foto encontrada." : "Nenhuma foto enviada."}</p>}
      </section>
    </>
  )
}
