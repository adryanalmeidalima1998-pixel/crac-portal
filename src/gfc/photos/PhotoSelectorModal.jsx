'use client'
import { useState, useEffect } from 'react'
import { EnvioFotos, juntarFotos } from './EnvioFotos'

function norm(s) {
  return (s || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, '')
    .trim().replace(/\s+/g, ' ')
}

export function PhotoSelectorModal({
  atleta,
  aoVincular,
  onClose,
}) {
  const [search, setSearch]   = useState('')
  const [photos, setPhotos]   = useState([])
  const [loading, setLoading] = useState(true)
  const [enviando, setEnviando] = useState(false)
  const [vinculando, setVinculando] = useState(false)
  const [erro, setErro] = useState('')
  const ocupado = enviando || vinculando
  const atletaId = atleta?.id
  useEffect(() => {
    if (!atletaId) return
    setSearch('')
    setErro('')
    setLoading(true)
    const controle = new AbortController()
    fetch('/api/photos', { signal: controle.signal })
      .then(r => r.json())
      .then(d => { if (!controle.signal.aborted) setPhotos(d.photos || []) })
      .catch(() => { if (!controle.signal.aborted) setPhotos([]) })
      .finally(() => { if (!controle.signal.aborted) setLoading(false) })
    return () => controle.abort()
  }, [atletaId])

  if (!atletaId) return null

  async function vincular(fotoId) {
    setErro('')
    setVinculando(true)
    try {
      const resposta = await fetch('/api/photo-map', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ atleta_id: atletaId, foto_id: fotoId }),
      })
      const dados = await resposta.json().catch(() => ({}))
      if (!resposta.ok || dados.atleta_id !== atletaId) throw new Error(dados.error || 'Não foi possível salvar o vínculo da foto.')
      aoVincular(dados.atleta_id, dados.foto_id)
      onClose()
    } catch (e) {
      setErro(e.message || 'Não foi possível salvar o vínculo da foto.')
    } finally {
      setVinculando(false)
    }
  }

  const filtered = photos.filter(p =>
    norm(p.canonical_name).includes(norm(search)) ||
    norm(p.filename || '').includes(norm(search))
  )

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-40" onClick={ocupado ? undefined : onClose} />

      <div className="seletor-fotos fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="seletor-fotos-painel bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">

          {/* HEADER */}
          <div className="seletor-fotos-cabecalho bg-gradient-to-r from-green-700 to-green-900 p-6 text-white">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-2xl font-black uppercase tracking-wide">Foto do Jogador</h2>
              <button onClick={onClose} disabled={ocupado} aria-label="Fechar seletor de fotos"
                className="w-8 h-8 rounded-full hover:bg-white/20 flex items-center justify-center transition-colors text-xl font-bold">
                ✕
              </button>
            </div>
            <p className="text-green-100 text-sm">
              <strong className="text-white">{atleta.nome}</strong> · Cadastro #{atletaId}
              {atleta.data_nascimento && ` · Nascimento ${String(atleta.data_nascimento).slice(0, 10).split('-').reverse().join('/')}`}
            </p>
          </div>

          {/* ENVIAR */}
          <div className="seletor-fotos-envio flex flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-4 py-3">
            <EnvioFotos desabilitado={loading || ocupado}
              aoAlterarEnvio={setEnviando} aoIniciar={() => { setSearch(''); setErro('') }}
              aoReceber={novas => setPhotos(anteriores => juntarFotos(novas, anteriores))}
              aoSelecionarFoto={vincular} />
          </div>
          {erro && <p role="alert" className="px-4 py-2 text-sm text-red-700">{erro}</p>}

          {/* SEARCH */}
          <div className="seletor-fotos-busca p-4 border-b border-gray-200 bg-gray-50">
            <input
              type="text"
              placeholder="Buscar foto..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              autoFocus
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-green-500 focus:ring-2 focus:ring-green-200"
            />
          </div>

          {/* GRID */}
          <div className="seletor-fotos-area flex-1 overflow-y-auto p-6 bg-white">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <div className="w-8 h-8 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <div className="seletor-fotos-grade grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-4">

                {/* SEM FOTO */}
                <button
                  onClick={() => vincular(null)}
                  disabled={ocupado}
                  className={`flex flex-col items-center gap-2 p-2 rounded-xl border-2 transition-all
                    ${!atleta.foto_id ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'}`}>
                  <div className="w-16 h-16 rounded-lg flex items-center justify-center bg-gray-100">
                    <svg className="w-8 h-8 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                  </div>
                  <p className="text-[10px] font-bold text-center text-gray-600 leading-tight">Sem Foto</p>
                </button>

                {/* FOTOS */}
                {filtered.map(photo => {
                  const isSelected = atleta.foto_id === photo.id
                  return (
                    <button
                      key={photo.id}
                      onClick={() => vincular(photo.id)}
                      disabled={ocupado}
                      className={`flex flex-col items-center gap-2 p-2 rounded-xl border-2 transition-all hover:shadow-md
                        ${isSelected ? 'border-green-500 bg-green-50 shadow-md' : 'border-gray-200 hover:border-green-300'}`}
                      title={photo.canonical_name}
                    >
                      <div className="w-16 h-16 rounded-lg overflow-hidden bg-gray-100">
                        <img
                          src={photo.url}
                          alt={photo.canonical_name}
                          className="w-full h-full object-cover object-top"
                          onError={e => { e.target.style.display = 'none' }}
                        />
                      </div>
                      <p className="text-[9px] font-bold text-gray-700 text-center line-clamp-2 leading-tight">
                        {photo.canonical_name.replace(/ \([0-9a-f]{16}\)$/, '')}
                      </p>
                    </button>
                  )
                })}

                {filtered.length === 0 && !loading && (
                  <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
                    <p className="text-gray-400 text-lg">Nenhuma foto encontrada</p>
                    <p className="text-gray-300 text-sm mt-1">Tente outro nome ou envie a foto acima</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* FOOTER */}
          <div className="seletor-fotos-rodape border-t border-gray-200 p-4 bg-gray-50 flex items-center justify-between">
            <p className="text-[9px] text-gray-400 uppercase tracking-widest">{photos.length} fotos disponíveis</p>
            <button onClick={onClose} disabled={ocupado}
              className="px-4 py-2 rounded-lg text-gray-700 bg-gray-200 hover:bg-gray-300 font-semibold transition-colors">
              Fechar
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
