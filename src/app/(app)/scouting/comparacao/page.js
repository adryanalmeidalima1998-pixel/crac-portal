'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Archive,
  ArrowLeftRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ImagePlus,
  LoaderCircle,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  Button,
  C,
  Field,
  PageHeader,
  Panel,
  ScoutingPage,
  StatusDot,
  inputStyle,
} from '@/cig/ScoutingUI'
import { exportComparisonPdf } from '@/cig/comparisonPdf'
import {
  aggregatePlayerGames,
  computePer90,
  parsePlayerStatsFile,
  percentOf,
} from '@/cig/parseStats'

const ROLE_PRESETS = [
  { value: 'FB', label: 'Lateral' },
  { value: 'CB', label: 'Zagueiro' },
  { value: 'DM', label: 'Volante' },
  { value: 'AM', label: 'Meia' },
  { value: 'WG', label: 'Extremo' },
  { value: 'ST', label: 'Centroavante' },
]

const FOOT_OPTIONS = ['Não informado', 'Direito', 'Esquerdo', 'Ambos']
const textAreaStyle = {
  ...inputStyle,
  minHeight: 112,
  resize: 'vertical',
  lineHeight: 1.55,
}
const compactTextAreaStyle = {
  ...textAreaStyle,
  minHeight: 88,
}


async function resizePhoto(file, maxSide = 900, quality = 0.86) {
  if (!file) return ''
  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '')) throw new Error('Envie uma foto JPG, PNG ou WEBP.')
  const source = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Não foi possível ler a foto.'))
    reader.readAsDataURL(file)
  })
  const image = await new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Não foi possível processar a foto.'))
    img.src = source
  })
  const sourceSide = Math.min(image.width, image.height)
  const sx = Math.max(0, (image.width - sourceSide) / 2)
  const sy = Math.max(0, (image.height - sourceSide) * 0.28)
  const outputSide = Math.min(maxSide, sourceSide)
  const canvas = document.createElement('canvas')
  canvas.width = outputSide
  canvas.height = outputSide
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, sx, sy, sourceSide, sourceSide, 0, 0, outputSide, outputSide)
  return canvas.toDataURL('image/jpeg', quality)
}

function stripDataset(dataset) {
  if (!dataset) return null
  return {
    fileName: dataset.fileName || '',
    matches: Number(dataset.matches) || 0,
    minutes: Number(dataset.minutes) || 0,
    agg: dataset.agg || {},
    per90: dataset.per90 || {},
    firstDate: dataset.firstDate ? new Date(dataset.firstDate).toISOString() : null,
    lastDate: dataset.lastDate ? new Date(dataset.lastDate).toISOString() : null,
    competitions: dataset.competitions || [],
    position: dataset.position || '',
    positionLabel: dataset.positionLabel || '',
    inferredClub: dataset.inferredClub || '',
  }
}

function round(value, decimals = 2) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function formatInteger(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n).toLocaleString('pt-BR') : '—'
}

function cleanNameFromFile(filename = '') {
  return String(filename)
    .replace(/\.(xlsx?|csv)$/i, '')
    .replace(/^player[ _-]*stats[ _-]*/i, '')
    .replace(/\(\d{6,}-?\d*\)$/i, '')
    .replace(/\(\d+\)$/i, '')
    .replace(/\s*\(\d+\)\s*$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeDate(value) {
  if (!value) return null
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value
  const s = String(value).trim()
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return new Date(`${iso[1]}-${iso[2]}-${iso[3]}T12:00:00`)
  const br = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/)
  if (br) return new Date(`${br[3]}-${br[2]}-${br[1]}T12:00:00`)
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

function dateLabel(value) {
  const d = normalizeDate(value)
  return d ? d.toLocaleDateString('pt-BR') : '—'
}

function mostUsedPosition(games = []) {
  const byPosition = new Map()
  for (const game of games) {
    const key = String(game.posicao || '').trim()
    if (!key) continue
    byPosition.set(key, (byPosition.get(key) || 0) + (Number(game.minutos) || 0))
  }
  return [...byPosition.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
}

function positionLabel(code = '') {
  const c = String(code).toUpperCase().trim()
  const map = {
    GK: 'Goleiro',
    RB: 'Lateral direito', RWB: 'Lateral direito',
    LB: 'Lateral esquerdo', LWB: 'Lateral esquerdo',
    RCB: 'Zagueiro direito', LCB: 'Zagueiro esquerdo', CB: 'Zagueiro',
    DMF: 'Volante', RDMF: 'Volante', LDMF: 'Volante', CDM: 'Volante',
    CMF: 'Médio', RCMF: 'Médio direito', LCMF: 'Médio esquerdo',
    AMF: 'Médio ofensivo central', CAM: 'Médio ofensivo central',
    RAMF: 'Médio ofensivo / direito', LAMF: 'Médio ofensivo / esquerdo',
    RW: 'Extremo direito', RWF: 'Extremo direito',
    LW: 'Extremo esquerdo', LWF: 'Extremo esquerdo',
    CF: 'Centroavante', RCF: 'Centroavante', LCF: 'Centroavante', SS: 'Segundo atacante',
  }
  return map[c] || code || ''
}

function guessRolePreset(position = '') {
  const p = String(position).toUpperCase()
  if (/RB|LB|RWB|LWB|LATERAL/.test(p)) return 'FB'
  if (/CB|ZAG/.test(p)) return 'CB'
  if (/DM|VOL/.test(p)) return 'DM'
  if (/AM|CM|MEI|MED/.test(p)) return 'AM'
  if (/RW|LW|WF|EXT|PONTA/.test(p)) return 'WG'
  if (/CF|ST|ATA|CENTRO/.test(p)) return 'ST'
  return 'FB'
}

function inferClub(games = []) {
  const recent = [...games]
    .sort((a, b) => (normalizeDate(b.data)?.getTime() || 0) - (normalizeDate(a.data)?.getTime() || 0))
    .slice(0, 8)
  const counts = new Map()
  for (const game of recent) {
    const label = String(game.jogo || '').replace(/\s+\d+\s*[:x-]\s*\d+.*$/i, '').trim()
    const parts = label.split(/\s+-\s+/).map(v => v.trim()).filter(Boolean)
    for (const team of parts) counts.set(team, (counts.get(team) || 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
}

function buildDataset(games, file) {
  const validGames = (games || []).filter(g => (Number(g.minutos) || 0) > 0)
  const agg = aggregatePlayerGames(validGames)
  const minutes = Number(agg.minutos) || 0
  const per90 = computePer90(agg, minutes)
  const dates = validGames.map(g => normalizeDate(g.data)).filter(Boolean).sort((a, b) => a - b)
  const competitions = [...new Set(validGames.map(g => g.competicao).filter(Boolean))]
  const position = mostUsedPosition(validGames)
  return {
    fileName: file?.name || '',
    games: validGames,
    matches: validGames.length,
    minutes,
    agg,
    per90,
    firstDate: dates[0] || null,
    lastDate: dates[dates.length - 1] || null,
    competitions,
    position,
    positionLabel: positionLabel(position),
    inferredClub: inferClub(validGames),
  }
}

const METRIC_PRESETS = {
  FB: [
    { label: 'Duelos defensivos /90', value: s => s.per90.duelosDefensivos },
    { label: 'Duelos defensivos ganhos', value: s => percentOf(s.agg.duelosDefensivosGanhos, s.agg.duelosDefensivos), suffix: '%' },
    { label: 'Recuperações /90', value: s => s.per90.recuperacoes },
    { label: 'Intercepções /90', value: s => s.per90.intercepcoes },
    { label: 'Cruzamentos /90', value: s => s.per90.cruzamentos },
    { label: 'Cruzamentos certos', value: s => percentOf(s.agg.cruzamentosCertos, s.agg.cruzamentos), suffix: '%' },
    { label: 'Dribles /90', value: s => s.per90.dribles },
    { label: 'Dribles certos', value: s => percentOf(s.agg.driblesCertos, s.agg.dribles), suffix: '%' },
    { label: 'Passes para terço final /90', value: s => s.per90.passesTercoFinal },
    { label: 'Corridas progressivas /90', value: s => s.per90.corridasSeguidas },
  ],
  CB: [
    { label: 'Duelos defensivos /90', value: s => s.per90.duelosDefensivos },
    { label: 'Duelos defensivos ganhos', value: s => percentOf(s.agg.duelosDefensivosGanhos, s.agg.duelosDefensivos), suffix: '%' },
    { label: 'Duelos aéreos /90', value: s => s.per90.duelosAereos },
    { label: 'Duelos aéreos ganhos', value: s => percentOf(s.agg.duelosAereosGanhos, s.agg.duelosAereos), suffix: '%' },
    { label: 'Intercepções /90', value: s => s.per90.intercepcoes },
    { label: 'Recuperações /90', value: s => s.per90.recuperacoes },
    { label: 'Passes longos /90', value: s => s.per90.passesLongos },
    { label: 'Passes longos certos', value: s => percentOf(s.agg.passesLongosCertos, s.agg.passesLongos), suffix: '%' },
    { label: 'Passes para frente /90', value: s => s.per90.passesFrente },
    { label: 'Perdas /90', value: s => s.per90.perdas },
  ],
  DM: [
    { label: 'Recuperações /90', value: s => s.per90.recuperacoes },
    { label: 'Duelos defensivos /90', value: s => s.per90.duelosDefensivos },
    { label: 'Duelos defensivos ganhos', value: s => percentOf(s.agg.duelosDefensivosGanhos, s.agg.duelosDefensivos), suffix: '%' },
    { label: 'Intercepções /90', value: s => s.per90.intercepcoes },
    { label: 'Passes para frente /90', value: s => s.per90.passesFrente },
    { label: 'Passes para terço final /90', value: s => s.per90.passesTercoFinal },
    { label: 'Passes em profundidade /90', value: s => s.per90.passesProfundidade },
    { label: 'Passes recebidos /90', value: s => s.per90.passesRecebidos },
    { label: 'Corridas progressivas /90', value: s => s.per90.corridasSeguidas },
    { label: 'Perdas /90', value: s => s.per90.perdas },
  ],
  AM: [
    { label: 'Assistências /90', value: s => s.per90.assistencias },
    { label: 'xA /90', value: s => s.per90.xa },
    { label: 'Assistências para remate /90', value: s => s.per90.assistenciasRemate },
    { label: 'Passes em profundidade /90', value: s => s.per90.passesProfundidade },
    { label: 'Passes para terço final /90', value: s => s.per90.passesTercoFinal },
    { label: 'Passes para área /90', value: s => s.per90.passesGrandeArea },
    { label: 'Dribles /90', value: s => s.per90.dribles },
    { label: 'Dribles certos', value: s => percentOf(s.agg.driblesCertos, s.agg.dribles), suffix: '%' },
    { label: 'Toques na área /90', value: s => s.per90.toquesArea },
    { label: 'Corridas progressivas /90', value: s => s.per90.corridasSeguidas },
  ],
  WG: [
    { label: 'Gols /90', value: s => s.per90.gols },
    { label: 'xG /90', value: s => s.per90.xg },
    { label: 'Assistências /90', value: s => s.per90.assistencias },
    { label: 'xA /90', value: s => s.per90.xa },
    { label: 'Dribles /90', value: s => s.per90.dribles },
    { label: 'Dribles certos', value: s => percentOf(s.agg.driblesCertos, s.agg.dribles), suffix: '%' },
    { label: 'Cruzamentos /90', value: s => s.per90.cruzamentos },
    { label: 'Passes para área /90', value: s => s.per90.passesGrandeArea },
    { label: 'Toques na área /90', value: s => s.per90.toquesArea },
    { label: 'Corridas progressivas /90', value: s => s.per90.corridasSeguidas },
  ],
  ST: [
    { label: 'Gols /90', value: s => s.per90.gols },
    { label: 'xG /90', value: s => s.per90.xg },
    { label: 'Remates /90', value: s => s.per90.remates },
    { label: 'Remates no alvo', value: s => percentOf(s.agg.rematesAlvo, s.agg.remates), suffix: '%' },
    { label: 'Toques na área /90', value: s => s.per90.toquesArea },
    { label: 'Duelos ofensivos /90', value: s => s.per90.duelosOfensivos },
    { label: 'Duelos ofensivos ganhos', value: s => percentOf(s.agg.duelosOfensivosGanhos, s.agg.duelosOfensivos), suffix: '%' },
    { label: 'Duelos aéreos /90', value: s => s.per90.duelosAereos },
    { label: 'Duelos aéreos ganhos', value: s => percentOf(s.agg.duelosAereosGanhos, s.agg.duelosAereos), suffix: '%' },
    { label: 'Passes recebidos /90', value: s => s.per90.passesRecebidos },
  ],
}

function datasetMetric(metric, dataset) {
  if (!dataset) return '—'
  const value = metric.value(dataset)
  const decimals = metric.suffix === '%' ? 1 : 2
  return `${round(value, decimals)}${metric.suffix || ''}`
}

function SectionNumber({ number, title, text }) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <span style={{ width: 26, height: 26, borderRadius: 7, display: 'grid', placeItems: 'center', background: C.ink, color: '#fff', fontSize: 10, fontWeight: 900, flex: '0 0 auto' }}>{number}</span>
      <div>
        <h2 style={{ fontSize: 14, fontWeight: 900, color: C.ink }}>{title}</h2>
        {text && <p style={{ marginTop: 2, color: C.muted, fontSize: 10.5, lineHeight: 1.45 }}>{text}</p>}
      </div>
    </div>
  )
}

function AthleteIdentity({ side, athlete, setAthlete }) {
  const photoRef = useRef(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const set = (key, value) => setAthlete(current => ({ ...current, [key]: value }))

  async function handlePhoto(file) {
    if (!file) return
    setPhotoBusy(true)
    setPhotoError('')
    try {
      set('photo', await resizePhoto(file))
    } catch (error) {
      setPhotoError(error?.message || 'Não foi possível processar a foto.')
    } finally {
      setPhotoBusy(false)
      if (photoRef.current) photoRef.current.value = ''
    }
  }

  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingBottom: 11, marginBottom: 12, borderBottom: `1px solid ${C.line}` }}>
        <div>
          <span style={{ fontSize: 9, color: C.muted, fontWeight: 900, letterSpacing: '.8px' }}>ATLETA {side}</span>
          <strong style={{ display: 'block', marginTop: 2, color: C.ink, fontSize: 14 }}>{athlete.name || 'Identificação'}</strong>
        </div>
        <span style={{ width: 26, height: 26, borderRadius: '50%', border: `1px solid ${C.green3}`, display: 'grid', placeItems: 'center', color: C.green, fontSize: 10, fontWeight: 900 }}>{side}</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '76px minmax(0,1fr)', gap: 12, marginBottom: 12, alignItems: 'center' }}>
        <button
          type="button"
          onClick={() => photoRef.current?.click()}
          disabled={photoBusy}
          title={athlete.photo ? 'Trocar foto' : 'Adicionar foto'}
          style={{ width: 76, height: 76, borderRadius: 10, border: `1px solid ${C.line}`, background: '#f5f7f8', overflow: 'hidden', display: 'grid', placeItems: 'center', cursor: photoBusy ? 'wait' : 'pointer', padding: 0 }}
        >
          {athlete.photo ? <img src={athlete.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }} /> : <span style={{ display: 'grid', gap: 4, placeItems: 'center', color: C.green }}><ImagePlus size={19} /><small style={{ fontSize: 8, fontWeight: 800 }}>FOTO</small></span>}
        </button>
        <div>
          <strong style={{ display: 'block', fontSize: 10.5, color: C.ink }}>{athlete.photo ? 'Foto adicionada' : 'Foto do atleta'}</strong>
          <p style={{ marginTop: 3, fontSize: 8.8, lineHeight: 1.4, color: C.muted }}>Usada também no PDF da comparação. Prefira uma foto frontal e com boa resolução.</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 7, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => photoRef.current?.click()} style={{ border: `1px solid ${C.green3}`, borderRadius: 7, background: '#fff', color: C.green, fontSize: 8.8, fontWeight: 850, padding: '5px 8px', cursor: 'pointer' }}>{photoBusy ? 'Processando…' : athlete.photo ? 'Trocar foto' : 'Adicionar foto'}</button>
            {athlete.photo && <button type="button" onClick={() => set('photo', '')} style={{ border: 0, background: 'transparent', color: C.red, fontSize: 8.8, fontWeight: 800, cursor: 'pointer', padding: '5px 2px' }}>Remover</button>}
          </div>
          {photoError && <p style={{ marginTop: 5, color: C.red, fontSize: 8.5 }}>{photoError}</p>}
        </div>
        <input ref={photoRef} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e => handlePhoto(e.target.files?.[0])} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 9 }}>
        <Field label="Nome do atleta"><input value={athlete.name} onChange={e => set('name', e.target.value)} style={inputStyle} placeholder="Ex.: Ruan" /></Field>
        <Field label="Clube"><input value={athlete.club} onChange={e => set('club', e.target.value)} style={inputStyle} placeholder="Clube atual" /></Field>
        <Field label="Posição / função"><input value={athlete.position} onChange={e => set('position', e.target.value)} style={inputStyle} placeholder="Ex.: Lateral direito" /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Field label="Idade"><input value={athlete.age} onChange={e => set('age', e.target.value)} style={inputStyle} inputMode="numeric" /></Field>
          <Field label="Pé"><select value={athlete.foot} onChange={e => set('foot', e.target.value)} style={inputStyle}>{FOOT_OPTIONS.map(item => <option key={item}>{item}</option>)}</select></Field>
        </div>
        <Field label="Perfil / característica"><input value={athlete.profile} onChange={e => set('profile', e.target.value)} style={inputStyle} placeholder="Ex.: lateral de força" /></Field>
        <Field label="Link de vídeo"><input value={athlete.video} onChange={e => set('video', e.target.value)} style={inputStyle} placeholder="https://..." /></Field>
      </div>
    </div>
  )
}

function UploadCard({ side, athlete, setAthlete, dataset, setDataset, onRoleGuess }) {
  const inputRef = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleFile(file) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const buffer = await file.arrayBuffer()
      const games = parsePlayerStatsFile(buffer, file.name)
      if (!games.length) throw new Error('Não encontrei partidas válidas neste arquivo.')
      const next = buildDataset(games, file)
      setDataset(next)
      setAthlete(current => ({
        ...current,
        name: current.name || cleanNameFromFile(file.name),
        club: current.club || next.inferredClub,
        position: current.position || next.positionLabel || next.position,
      }))
      onRoleGuess?.(guessRolePreset(next.position || next.positionLabel))
    } catch (err) {
      setError(err?.message || 'Não foi possível ler a planilha.')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div style={{ border: `1px solid ${dataset ? '#bfd0d9' : C.line}`, borderRadius: 12, background: '#fff', overflow: 'hidden' }}>
      <div style={{ padding: '12px 13px', borderBottom: `1px solid ${C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <span style={{ color: C.muted, fontSize: 8.5, fontWeight: 900, letterSpacing: '.7px' }}>DADOS · ATLETA {side}</span>
          <strong style={{ color: C.ink, display: 'block', marginTop: 2, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{athlete.name || `Atleta ${side}`}</strong>
        </div>
        {dataset ? <CheckCircle2 size={17} color={C.green} /> : <FileSpreadsheet size={17} color={C.muted} />}
      </div>
      <div style={{ padding: 13 }}>
        {!dataset ? (
          <button onClick={() => inputRef.current?.click()} disabled={busy} style={{ width: '100%', minHeight: 92, borderRadius: 10, border: `1px dashed ${C.green3}`, background: '#f8fafb', display: 'grid', placeItems: 'center', cursor: busy ? 'wait' : 'pointer', color: C.green }}>
            <span style={{ display: 'grid', placeItems: 'center', gap: 5 }}><Upload size={18} /><strong style={{ fontSize: 10.5 }}>{busy ? 'Lendo planilha…' : 'Enviar Excel de dados locais'}</strong><small style={{ color: C.muted, fontSize: 8.5 }}>Wyscout PlayerStats · .xlsx</small></span>
          </button>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
              <div><span style={{ fontSize: 8.5, color: C.muted }}>JOGOS</span><strong style={{ display: 'block', color: C.ink, fontSize: 16, marginTop: 2 }}>{dataset.matches}</strong></div>
              <div><span style={{ fontSize: 8.5, color: C.muted }}>MINUTOS</span><strong style={{ display: 'block', color: C.ink, fontSize: 16, marginTop: 2 }}>{formatInteger(dataset.minutes)}</strong></div>
              <div><span style={{ fontSize: 8.5, color: C.muted }}>POSIÇÃO MAIS USADA</span><strong style={{ display: 'block', color: C.ink, fontSize: 11, marginTop: 4 }}>{dataset.position || '—'}</strong></div>
            </div>
            <div style={{ marginTop: 10, paddingTop: 9, borderTop: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', gap: 9, alignItems: 'center' }}>
              <div style={{ minWidth: 0 }}>
                <p title={dataset.fileName} style={{ fontSize: 8.5, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{dataset.fileName}</p>
                <p style={{ fontSize: 8.5, color: C.muted, marginTop: 2 }}>{dateLabel(dataset.firstDate)} → {dateLabel(dataset.lastDate)}</p>
              </div>
              <button onClick={() => setDataset(null)} title="Remover arquivo" style={{ border: 0, background: 'transparent', color: C.muted, cursor: 'pointer', padding: 4 }}><X size={15} /></button>
            </div>
          </>
        )}
        <input ref={inputRef} hidden type="file" accept=".xlsx,.xls" onChange={e => handleFile(e.target.files?.[0])} />
        {error && <div style={{ marginTop: 9, display: 'flex', gap: 6, alignItems: 'flex-start', color: C.red, fontSize: 9.5 }}><AlertCircle size={13} style={{ marginTop: 1, flex: '0 0 auto' }} />{error}</div>}
      </div>
    </div>
  )
}

function DataComparison({ datasetA, datasetB, role }) {
  const metrics = METRIC_PRESETS[role] || METRIC_PRESETS.FB
  if (!datasetA || !datasetB) {
    return <div style={{ padding: '26px 12px', textAlign: 'center', color: C.muted, fontSize: 10.5 }}>Envie uma planilha para cada atleta para montar a comparação de dados.</div>
  }
  return (
    <div className="scout-scroll" style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
        <thead>
          <tr>
            <th style={{ width: '30%', textAlign: 'right', padding: '9px 12px', borderBottom: `1px solid ${C.line}`, color: C.green, fontSize: 10, fontWeight: 900 }}>ATLETA A</th>
            <th style={{ width: '40%', textAlign: 'center', padding: '9px 12px', borderBottom: `1px solid ${C.line}`, color: C.muted, fontSize: 9, fontWeight: 900 }}>MÉTRICA</th>
            <th style={{ width: '30%', textAlign: 'left', padding: '9px 12px', borderBottom: `1px solid ${C.line}`, color: C.ink, fontSize: 10, fontWeight: 900 }}>ATLETA B</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(metric => (
            <tr key={metric.label}>
              <td style={{ textAlign: 'right', padding: '10px 12px', borderBottom: `1px solid #edf1f3`, color: C.ink, fontWeight: 850, fontSize: 11 }}>{datasetMetric(metric, datasetA)}</td>
              <td style={{ textAlign: 'center', padding: '10px 12px', borderBottom: `1px solid #edf1f3`, color: C.muted, fontSize: 9.5 }}>{metric.label}</td>
              <td style={{ textAlign: 'left', padding: '10px 12px', borderBottom: `1px solid #edf1f3`, color: C.ink, fontWeight: 850, fontSize: 11 }}>{datasetMetric(metric, datasetB)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const emptyAthlete = () => ({ name: '', club: '', position: '', age: '', foot: 'Não informado', profile: '', video: '', photo: '', reading: '' })

export default function ComparisonPage() {
  const [athleteA, setAthleteA] = useState(emptyAthlete)
  const [athleteB, setAthleteB] = useState(emptyAthlete)
  const [datasetA, setDatasetA] = useState(null)
  const [datasetB, setDatasetB] = useState(null)
  const [role, setRole] = useState('FB')
  const [directComparison, setDirectComparison] = useState('')
  const [aAdds, setAAdds] = useState('')
  const [bAdds, setBAdds] = useState('')
  const [context, setContext] = useState('')
  const [conclusion, setConclusion] = useState('')
  const [conditions, setConditions] = useState('')
  const [direction, setDirection] = useState('Sem definição')

  const [comparisonId, setComparisonId] = useState(null)
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState('')
  const [saving, setSaving] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [loadingComparison, setLoadingComparison] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiveLoading, setArchiveLoading] = useState(false)
  const [archive, setArchive] = useState([])

  const hasData = Boolean(datasetA && datasetB)
  const roleLabel = ROLE_PRESETS.find(item => item.value === role)?.label || 'Não informada'

  const comparisonPayload = useMemo(() => ({
    athleteA,
    athleteB,
    datasetA: stripDataset(datasetA),
    datasetB: stripDataset(datasetB),
    role,
    directComparison,
    aAdds,
    bAdds,
    context,
    conclusion,
    conditions,
    direction,
  }), [athleteA, athleteB, datasetA, datasetB, role, directComparison, aAdds, bAdds, context, conclusion, conditions, direction])

  const currentSnapshot = useMemo(() => JSON.stringify(comparisonPayload), [comparisonPayload])
  const isDirty = currentSnapshot !== lastSavedSnapshot

  const sampleAlert = useMemo(() => {
    if (!hasData) return null
    const a = datasetA.minutes || 0
    const b = datasetB.minutes || 0
    if (!a || !b) return null
    const ratio = Math.max(a, b) / Math.min(a, b)
    return ratio >= 1.8 ? 'As amostras têm volumes bem diferentes. Leia as taxas por 90 junto da minutagem total.' : null
  }, [datasetA, datasetB, hasData])

  function clearState() {
    setAthleteA(emptyAthlete())
    setAthleteB(emptyAthlete())
    setDatasetA(null)
    setDatasetB(null)
    setRole('FB')
    setDirectComparison('')
    setAAdds('')
    setBAdds('')
    setContext('')
    setConclusion('')
    setConditions('')
    setDirection('Sem definição')
    setComparisonId(null)
    setLastSavedSnapshot('')
    setFeedback('')
    if (typeof window !== 'undefined') window.history.replaceState({}, '', '/scouting/comparacao')
  }

  function reset() {
    if (!window.confirm('Limpar toda a comparação atual e iniciar uma nova?')) return
    clearState()
  }

  function hydrate(payload = {}, id = null) {
    const nextA = { ...emptyAthlete(), ...(payload.athleteA || {}) }
    const nextB = { ...emptyAthlete(), ...(payload.athleteB || {}) }
    const normalized = {
      athleteA: nextA,
      athleteB: nextB,
      datasetA: payload.datasetA || null,
      datasetB: payload.datasetB || null,
      role: payload.role || 'FB',
      directComparison: payload.directComparison || '',
      aAdds: payload.aAdds || '',
      bAdds: payload.bAdds || '',
      context: payload.context || '',
      conclusion: payload.conclusion || '',
      conditions: payload.conditions || '',
      direction: payload.direction || 'Sem definição',
    }
    setAthleteA(nextA)
    setAthleteB(nextB)
    setDatasetA(normalized.datasetA)
    setDatasetB(normalized.datasetB)
    setRole(normalized.role)
    setDirectComparison(normalized.directComparison)
    setAAdds(normalized.aAdds)
    setBAdds(normalized.bAdds)
    setContext(normalized.context)
    setConclusion(normalized.conclusion)
    setConditions(normalized.conditions)
    setDirection(normalized.direction)
    setComparisonId(id ? String(id) : null)
    setLastSavedSnapshot(JSON.stringify({ ...normalized, datasetA: stripDataset(normalized.datasetA), datasetB: stripDataset(normalized.datasetB) }))
  }

  async function loadComparison(id) {
    if (!id) return
    setLoadingComparison(true)
    setFeedback('')
    try {
      const response = await fetch(`/api/cig/comparacoes-atletas?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Não foi possível carregar a comparação.')
      hydrate(body.comparison?.payload || {}, body.comparison?.id || id)
      if (typeof window !== 'undefined') window.history.replaceState({}, '', `/scouting/comparacao?id=${body.comparison?.id || id}`)
      setArchiveOpen(false)
      setFeedback('Comparação carregada.')
    } catch (error) {
      setFeedback(error?.message || 'Não foi possível carregar a comparação.')
    } finally {
      setLoadingComparison(false)
    }
  }

  async function loadArchive() {
    setArchiveLoading(true)
    try {
      const response = await fetch('/api/cig/comparacoes-atletas', { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Não foi possível carregar o acervo.')
      setArchive(Array.isArray(body.comparisons) ? body.comparisons : [])
    } catch (error) {
      setFeedback(error?.message || 'Não foi possível carregar o acervo.')
    } finally {
      setArchiveLoading(false)
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    const id = new URLSearchParams(window.location.search).get('id')
    if (id) loadComparison(id)
  }, [])

  useEffect(() => {
    if (archiveOpen) loadArchive()
  }, [archiveOpen])

  async function saveComparison() {
    setSaving(true)
    setFeedback('')
    try {
      const titleA = athleteA.name?.trim() || 'Atleta A'
      const titleB = athleteB.name?.trim() || 'Atleta B'
      const response = await fetch('/api/cig/comparacoes-atletas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: comparisonId,
          titulo: `Comparação - ${titleA} x ${titleB}`,
          payload: comparisonPayload,
        }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Não foi possível salvar a comparação.')
      const id = body.comparison?.id
      if (id) {
        setComparisonId(String(id))
        window.history.replaceState({}, '', `/scouting/comparacao?id=${id}`)
      }
      setLastSavedSnapshot(JSON.stringify(comparisonPayload))
      setFeedback('Comparação salva na plataforma.')
      if (archiveOpen) loadArchive()
    } catch (error) {
      setFeedback(error?.message || 'Não foi possível salvar a comparação.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteComparison(id) {
    if (!window.confirm('Excluir esta comparação do acervo?')) return
    try {
      const response = await fetch(`/api/cig/comparacoes-atletas?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error || 'Não foi possível excluir a comparação.')
      setArchive(items => items.filter(item => String(item.id) !== String(id)))
      if (String(comparisonId) === String(id)) clearState()
    } catch (error) {
      setFeedback(error?.message || 'Não foi possível excluir a comparação.')
    }
  }

  async function handlePdf() {
    setPdfBusy(true)
    setFeedback('')
    try {
      const metricRows = hasData
        ? (METRIC_PRESETS[role] || METRIC_PRESETS.FB).map(metric => ({
            label: metric.label,
            a: datasetMetric(metric, datasetA),
            b: datasetMetric(metric, datasetB),
          }))
        : []
      await exportComparisonPdf({ ...comparisonPayload, roleLabel, metrics: metricRows })
    } catch (error) {
      setFeedback(error?.message || 'Não foi possível gerar o PDF.')
    } finally {
      setPdfBusy(false)
    }
  }

  const statusLabel = loadingComparison
    ? 'CARREGANDO'
    : comparisonId && !isDirty
      ? 'SALVO NA PLATAFORMA'
      : comparisonId
        ? 'ALTERAÇÕES NÃO SALVAS'
        : 'EM PREENCHIMENTO'

  return (
    <ScoutingPage maxWidth={1480}>
      <PageHeader
        eyebrow="SCOUTING · COMPARAÇÃO"
        title="Comparação de atletas"
        subtitle="Uma leitura única para colocar dois jogadores lado a lado: observação do scout, Excel de dados locais e conclusão para decisão. O dado apoia a leitura; não substitui o vídeo."
        status={<StatusDot color={comparisonId && !isDirty ? C.green : C.amber}>{statusLabel}</StatusDot>}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <Button variant="secondary" onClick={() => setArchiveOpen(open => !open)}><Archive size={14} /> Acervo</Button>
            <Button variant="secondary" onClick={reset}><RotateCcw size={14} /> Nova</Button>
            <Button variant="secondary" onClick={handlePdf} disabled={pdfBusy}><Download size={14} /> {pdfBusy ? 'Gerando…' : 'PDF'}</Button>
            <Button onClick={saveComparison} disabled={saving}><Save size={14} /> {saving ? 'Salvando…' : 'Salvar comparação'}</Button>
          </div>
        }
      />

      {feedback && (
        <div style={{ marginTop: -5, marginBottom: 12, padding: '9px 12px', borderRadius: 9, background: '#f7f9fa', border: `1px solid ${C.line}`, color: C.ink, fontSize: 9.5 }}>
          {feedback}
        </div>
      )}

      {archiveOpen && (
        <Panel
          title={<SectionNumber number="AC" title="Acervo de comparações" text="Abra uma comparação já salva para revisar, atualizar ou gerar novamente o PDF." />}
          bodyStyle={{ padding: 0 }}
          style={{ marginBottom: 14 }}
        >
          {archiveLoading ? (
            <div style={{ padding: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: C.muted, fontSize: 10 }}><LoaderCircle size={15} className="animate-spin" /> Carregando comparações…</div>
          ) : archive.length ? (
            <div style={{ display: 'grid' }}>
              {archive.map((item, index) => (
                <div key={item.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'center', padding: '12px 15px', borderTop: index ? `1px solid ${C.line}` : 'none' }}>
                  <button onClick={() => loadComparison(item.id)} style={{ textAlign: 'left', border: 0, background: 'transparent', padding: 0, cursor: 'pointer', minWidth: 0 }}>
                    <strong style={{ display: 'block', color: C.ink, fontSize: 11.5 }}>{item.atleta_a || 'Atleta A'} <span style={{ color: C.muted, fontWeight: 600 }}>x</span> {item.atleta_b || 'Atleta B'}</strong>
                    <span style={{ display: 'block', marginTop: 3, color: C.muted, fontSize: 8.7 }}>Atualizada em {item.updated_at ? new Date(item.updated_at).toLocaleString('pt-BR') : '—'}</span>
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Button variant="secondary" onClick={() => loadComparison(item.id)} style={{ padding: '6px 9px' }}>Abrir</Button>
                    <button onClick={() => deleteComparison(item.id)} title="Excluir comparação" style={{ border: 0, background: 'transparent', color: C.red, cursor: 'pointer', padding: 5 }}><Trash2 size={15} /></button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: 22, textAlign: 'center', color: C.muted, fontSize: 10 }}>Nenhuma comparação salva ainda.</div>
          )}
        </Panel>
      )}

      <div style={{ display: 'grid', gap: 14 }}>
        <Panel
          title={<SectionNumber number="01" title="Identificação dos atletas" text="Cadastre somente o que ajuda a contextualizar a comparação." />}
          bodyStyle={{ padding: 16 }}
        >
          <div className="scout-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 22 }}>
            <AthleteIdentity side="A" athlete={athleteA} setAthlete={setAthleteA} />
            <AthleteIdentity side="B" athlete={athleteB} setAthlete={setAthleteB} />
          </div>
        </Panel>

        <Panel
          title={<SectionNumber number="02" title="Leitura comparativa" text="Primeiro descreva o que você viu. Evite repetir números que já estarão no bloco de dados." />}
          bodyStyle={{ padding: 16 }}
        >
          <div className="scout-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label={`Como joga · ${athleteA.name || 'Atleta A'}`}><textarea value={athleteA.reading} onChange={e => setAthleteA(v => ({ ...v, reading: e.target.value }))} style={textAreaStyle} placeholder="Descreva função, comportamentos recorrentes e contexto em que aparecem." /></Field>
            <Field label={`Como joga · ${athleteB.name || 'Atleta B'}`}><textarea value={athleteB.reading} onChange={e => setAthleteB(v => ({ ...v, reading: e.target.value }))} style={textAreaStyle} placeholder="Descreva função, comportamentos recorrentes e contexto em que aparecem." /></Field>
          </div>
          <div style={{ marginTop: 12 }}>
            <Field label="Comparação direta"><textarea value={directComparison} onChange={e => setDirectComparison(e.target.value)} style={{ ...textAreaStyle, minHeight: 126 }} placeholder="Compare os dois de forma objetiva: onde são parecidos, onde se separam e como essas diferenças aparecem no jogo." /></Field>
          </div>
          <div className="scout-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
            <Field label={`${athleteA.name || 'Atleta A'} oferece mais`}><textarea value={aAdds} onChange={e => setAAdds(e.target.value)} style={compactTextAreaStyle} placeholder="Comportamentos ou recursos em que A entrega mais." /></Field>
            <Field label={`${athleteB.name || 'Atleta B'} oferece mais`}><textarea value={bAdds} onChange={e => setBAdds(e.target.value)} style={compactTextAreaStyle} placeholder="Comportamentos ou recursos em que B entrega mais." /></Field>
          </div>
          <div style={{ marginTop: 12 }}>
            <Field label="Encaixe / contexto de uso"><textarea value={context} onChange={e => setContext(e.target.value)} style={compactTextAreaStyle} placeholder="Em qual contexto cada um faz mais sentido? Que tipo de equipe, função ou necessidade favorece um ou outro?" /></Field>
          </div>
        </Panel>

        <Panel
          title={<SectionNumber number="03" title="Comparação de dados locais" text="Envie o Excel individual de cada atleta. O sistema lê o recorte do arquivo e normaliza as métricas por 90 quando necessário." />}
          action={
            <Field label="Função comparada" style={{ minWidth: 190 }}>
              <select value={role} onChange={e => setRole(e.target.value)} style={{ ...inputStyle, padding: '7px 9px' }}>{ROLE_PRESETS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
            </Field>
          }
          bodyStyle={{ padding: 16 }}
        >
          <div className="scout-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <UploadCard side="A" athlete={athleteA} setAthlete={setAthleteA} dataset={datasetA} setDataset={setDatasetA} onRoleGuess={setRole} />
            <UploadCard side="B" athlete={athleteB} setAthlete={setAthleteB} dataset={datasetB} setDataset={setDatasetB} onRoleGuess={current => { if (!datasetA) setRole(current) }} />
          </div>

          {sampleAlert && <div style={{ marginTop: 12, padding: '9px 11px', borderRadius: 9, border: '1px solid #ead8b5', background: '#fffaf0', color: '#8b650e', fontSize: 9.5, display: 'flex', gap: 7, alignItems: 'center' }}><AlertCircle size={13} />{sampleAlert}</div>}

          <div style={{ marginTop: 14, borderTop: `1px solid ${C.line}`, paddingTop: 5 }}>
            {hasData && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 12, alignItems: 'center', padding: '10px 12px 4px' }}>
                <div style={{ textAlign: 'right' }}><strong style={{ color: C.green, fontSize: 12 }}>{athleteA.name || 'Atleta A'}</strong><p style={{ color: C.muted, fontSize: 8.5, marginTop: 2 }}>{datasetA.matches} jogos · {formatInteger(datasetA.minutes)} min</p></div>
                <ArrowLeftRight size={16} color={C.muted} />
                <div><strong style={{ color: C.ink, fontSize: 12 }}>{athleteB.name || 'Atleta B'}</strong><p style={{ color: C.muted, fontSize: 8.5, marginTop: 2 }}>{datasetB.matches} jogos · {formatInteger(datasetB.minutes)} min</p></div>
              </div>
            )}
            <DataComparison datasetA={datasetA} datasetB={datasetB} role={role} />
          </div>
          <p style={{ marginTop: 10, color: C.muted, fontSize: 8.8, lineHeight: 1.45 }}>As métricas são calculadas apenas a partir dos arquivos enviados nesta comparação. Percentuais usam o total de ações do próprio recorte; valores /90 são normalizados pela minutagem.</p>
        </Panel>

        <Panel
          title={<SectionNumber number="04" title="Conclusão" text="Feche a análise em linguagem de decisão, deixando claro por que um perfil faz mais sentido — ou por que os dois atendem necessidades diferentes." />}
          bodyStyle={{ padding: 16 }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 220px', gap: 12 }} className="scout-two-col">
            <Field label="Conclusão final"><textarea value={conclusion} onChange={e => setConclusion(e.target.value)} style={{ ...textAreaStyle, minHeight: 132 }} placeholder="Síntese final da comparação, com o que pesa para a decisão." /></Field>
            <div style={{ display: 'grid', alignContent: 'start', gap: 10 }}>
              <Field label="Direcionamento interno"><select value={direction} onChange={e => setDirection(e.target.value)} style={inputStyle}><option>Sem definição</option><option>Priorizar atleta A</option><option>Priorizar atleta B</option><option>Manter ambos no radar</option><option>Perfis para contextos diferentes</option><option>Não avançar</option></select></Field>
              <div style={{ padding: 11, borderRadius: 9, background: '#f7f9fa', border: `1px solid ${C.line}` }}><span style={{ display: 'block', color: C.muted, fontSize: 8.5, fontWeight: 900 }}>LEITURA ATUAL</span><strong style={{ display: 'block', color: C.ink, fontSize: 11, marginTop: 4 }}>{direction}</strong></div>
            </div>
          </div>
          <div style={{ marginTop: 12 }}><Field label="Condições / pontos que ainda precisam ser validados"><textarea value={conditions} onChange={e => setConditions(e.target.value)} style={compactTextAreaStyle} placeholder="Ex.: adaptação, condição física, custo, contrato, comportamento em outro modelo de jogo ou necessidade de mais vídeo." /></Field></div>
        </Panel>
      </div>
    </ScoutingPage>
  )
}
