'use client'
import { useRef, useState } from 'react'
import { TIPOS_FOTO } from '@/lib/futebol/fotos'
import { prepararFoto } from './prepararFoto'

const FOTOS_SIMULTANEAS = 2

export function juntarFotos(novas, anteriores) {
  const ids = new Set(novas.map(f => f.id))
  return [...new Map(novas.map(f => [f.id, f])).values(), ...anteriores.filter(f => !ids.has(f.id))]
}

async function enviarFoto(file, nomeAtleta) {
  const foto = await prepararFoto(file)
  const fd = new FormData()
  fd.append('file', foto, file.name)
  if (nomeAtleta) fd.append('canonical_name', nomeAtleta)
  else fd.append('modo', 'galeria')
  const r = await fetch('/api/photos', { method: 'POST', body: fd }).catch(() => {
    throw new Error('A conexão falhou durante o envio. Tente novamente.')
  })
  if (r.status === 413) throw new Error('A foto excedeu o limite de envio do portal.')
  if (r.status === 401 || r.redirected) throw new Error('Sua sessão expirou. Entre novamente no portal.')
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.photo) throw new Error(d.error || 'O portal não conseguiu salvar a foto. Tente novamente.')
  return d.photo
}

export function EnvioFotos({ nomeAtleta, aoSelecionarFoto, aoReceber, aoAlterarEnvio, aoIniciar, desabilitado = false }) {
  const input = useRef(null)
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')

  async function enviar(arquivos) {
    if (!arquivos.length) return
    setEnviando(true)
    setAviso('')
    setErro('')
    aoAlterarEnvio?.(true)
    aoIniciar?.()
    try {
      if (arquivos.length === 1 && nomeAtleta && aoSelecionarFoto) {
        aoSelecionarFoto(await enviarFoto(arquivos[0], nomeAtleta))
        return
      }
      const falhas = []
      let concluidas = 0
      for (let inicio = 0; inicio < arquivos.length; inicio += FOTOS_SIMULTANEAS) {
        setAviso(`Enviando fotos · ${inicio} de ${arquivos.length} processadas`)
        const lote = arquivos.slice(inicio, inicio + FOTOS_SIMULTANEAS)
        const resultados = await Promise.allSettled(lote.map(file => enviarFoto(file)))
        const novas = []
        resultados.forEach((res, i) => {
          if (res.status === 'fulfilled') novas.push(res.value)
          else falhas.push(`${lote[i].name}: ${res.reason?.message || 'Falha no envio.'}`)
        })
        concluidas += novas.length
        if (novas.length) aoReceber(novas)
      }
      setAviso(concluidas ? `${concluidas} de ${arquivos.length} fotos enviadas.` : '')
      if (falhas.length) setErro(falhas.join('\n'))
    } catch (e) { setErro(`${arquivos[0].name}: ${e.message}`) }
    finally { setEnviando(false); aoAlterarEnvio?.(false) }
  }

  return (
    <div className="toolbar" style={{ flexWrap: 'wrap' }}>
      <button type="button" className="btn" disabled={desabilitado || enviando} onClick={() => input.current?.click()}>
        {enviando ? 'Enviando...' : 'Enviar fotos do computador'}
      </button>
      <input ref={input} type="file" multiple accept={TIPOS_FOTO.join(',')} hidden
        aria-label="Selecionar fotos do computador" disabled={desabilitado || enviando}
        onChange={e => { const arquivos = Array.from(e.currentTarget.files || []); e.currentTarget.value = ''; void enviar(arquivos) }} />
      <span className="small muted">JPG, PNG ou WEBP. Fotos grandes são otimizadas antes do envio.</span>
      {aviso && <p className="small" role="status" style={{ flexBasis: '100%' }}>{aviso}</p>}
      {erro && <p className="small neg" style={{ flexBasis: '100%', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }} role="alert">{erro}</p>}
    </div>
  )
}
