// @ts-nocheck
// Trazido do CIG (Guarani) e adaptado à plataforma: marca do ambiente e APIs por cliente.
'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import {
  ArrowLeft,
  Save,
  Eye,
  Upload,
  FileText,
  Trash2,
  Plus,
  Download,
} from 'lucide-react'
import {
  Button,
  Panel,
  Field,
  Select,
  Tabs,
  ErrorNotice,
  inputClass,
  Modal,
} from '../shared/workspace-ui'
import { useUnsavedChanges } from '../shared/use-records'
import {
  POSITIONS,
  REPORT_STATUS,
  DECISIONS,
  api,
  validateRecord,
  fmtDate,
  safeUrl,
  defaultPitchPosition,
  resolvePitchPosition,
} from '../shared/workspace'
import {
  buildScoutingPdf,
  reportFilename,
} from './scouting-pdf'
import { prepareReportPhoto } from './report-photo'
import { useBrand } from '../brand'

const REPORT_POSITION_TO_PITCH = {
  GOL: ['Goleiro'],
  LD: ['Lateral Direito'],
  LE: ['Lateral Esquerdo'],
  ZAG: ['Zagueiro Direito', 'Zagueiro Esquerdo'],
  VOL: ['Volante'],
  MEI: ['Médio Esquerdo', 'Médio Direito', 'Médio Ofensivo Central'],
  EXT: ['Extremo Direito', 'Extremo Esquerdo'],
  CA: ['Centroavante'],
}

function isSameSquadFunction(reportPosition, pitchPosition) {
  return (REPORT_POSITION_TO_PITCH[reportPosition] || []).includes(String(pitchPosition || ''))
}

const SOURCE_POSITION_ALIASES = [
  ['GOL', ['goleiro', 'goalkeeper', 'gk']],
  ['LD', ['lateral direito', 'right back', 'right-back', 'rb', 'rwb']],
  ['LE', ['lateral esquerdo', 'left back', 'left-back', 'lb', 'lwb']],
  ['ZAG', ['zagueiro', 'defensor central', 'centre back', 'center back', 'cb']],
  ['VOL', ['volante', 'defensive midfielder', 'dmf', 'dm']],
  ['EXT', ['extremo', 'ponta', 'winger', 'right winger', 'left winger', 'rw', 'lw']],
  ['CA', ['centroavante', 'centro-avante', 'striker', 'centre forward', 'center forward', 'cf', 'st']],
  ['MEI', ['meia', 'medio', 'médio', 'midfielder', 'attacking midfielder', 'amf', 'cmf', 'cm']],
]

function sourcePositionToReport(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (!raw) return ''
  const exact = String(value || '').trim().toUpperCase()
  if (POSITIONS.includes(exact)) return exact
  for (const [code, aliases] of SOURCE_POSITION_ALIASES) {
    if (aliases.some((alias) => raw === alias || raw.includes(alias))) return code
  }
  return ''
}

async function photoData(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw new Error('Use uma foto PNG, JPG ou WebP.')
  if (file.size > 8 * 1024 * 1024) throw new Error('A foto pode ter até 8 MB.')
  const url = URL.createObjectURL(file)
  try {
    return await prepareReportPhoto(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}
function ExpandingTextarea(props) {
  const ref = useRef(null)
  const resize = useCallback(() => {
    const element = ref.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight + 2}px`
  }, [])
  useEffect(resize, [props.value, resize])
  useEffect(() => {
    window.addEventListener('resize', resize)
    let observer
    if (typeof ResizeObserver !== 'undefined') {
      let width = 0
      observer = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width !== width) {
          width = entry.contentRect.width
          resize()
        }
      })
      if (ref.current?.parentElement)
        observer.observe(ref.current.parentElement)
    }
    return () => {
      window.removeEventListener('resize', resize)
      observer?.disconnect()
    }
  }, [resize])
  return <textarea {...props} ref={ref} />
}
function ReportTextField({ label, value = '', onChange, rows = 3, hint }) {
  return (
    <Field label={label} hint={hint}>
      <ExpandingTextarea
        aria-label={label}
        className={`${inputClass} min-h-24 resize-none overflow-hidden py-2.5 leading-6`}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="mt-1 block text-right text-[11px] text-slate-400">
        {value.length} caracteres
      </span>
    </Field>
  )
}

function PitchPositionPicker({ position, value, onChange, disabled = false }) {
  const point = resolvePitchPosition(position, value)
  const markerX = point.x * 100
  const markerY = point.y * 152

  const choosePoint = (event) => {
    if (disabled) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = Math.min(0.97, Math.max(0.03, (event.clientX - rect.left) / rect.width))
    const y = Math.min(0.97, Math.max(0.03, (event.clientY - rect.top) / rect.height))
    onChange({ x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) })
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-800">Posição no campo</h4>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Clique no ponto de atuação principal. O mesmo campinho e marcador serão levados para o PDF.
          </p>
        </div>
        <button
          type="button"
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => onChange(defaultPitchPosition(position))}
          disabled={disabled}
        >
          Usar posição padrão
        </button>
      </div>
      <div className="grid items-center gap-5 sm:grid-cols-[220px_1fr]">
        <button
          type="button"
          aria-label={`Selecionar posição de ${position || 'atuação'} no campo`}
          title="Clique no local onde o atleta atua"
          disabled={disabled}
          onClick={choosePoint}
          className="relative mx-auto block w-full max-w-[220px] overflow-hidden rounded-lg border-2 border-[#0b5b3c] bg-[#0b7447] shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--cig-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed"
          style={{ aspectRatio: '100 / 152' }}
        >
          <svg
            viewBox="0 0 100 152"
            className="absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <rect x="4" y="4" width="92" height="144" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <line x1="4" y1="76" x2="96" y2="76" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <circle cx="50" cy="76" r="12" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <circle cx="50" cy="76" r="1.1" fill="rgba(255,255,255,.88)" />
            <rect x="24" y="4" width="52" height="23" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <rect x="36" y="4" width="28" height="10" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <circle cx="50" cy="18" r="1.1" fill="rgba(255,255,255,.88)" />
            <path d="M40 27 A12 12 0 0 0 60 27" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <rect x="24" y="125" width="52" height="23" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <rect x="36" y="138" width="28" height="10" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <circle cx="50" cy="134" r="1.1" fill="rgba(255,255,255,.88)" />
            <path d="M40 125 A12 12 0 0 1 60 125" fill="none" stroke="rgba(255,255,255,.88)" strokeWidth="1.1" />
            <rect x="43" y="1.5" width="14" height="2.5" fill="none" stroke="rgba(255,255,255,.75)" strokeWidth="1" />
            <rect x="43" y="148" width="14" height="2.5" fill="none" stroke="rgba(255,255,255,.75)" strokeWidth="1" />
            <circle cx={markerX} cy={markerY} r="5.8" fill="#d6b56b" stroke="#ffffff" strokeWidth="2.1" />
            <circle cx={markerX} cy={markerY} r="1.7" fill="#064e35" />
          </svg>
        </button>
        <div className="text-sm leading-6 text-slate-600">
          <p>
            <strong className="font-semibold text-slate-800">{position || 'Posição'}</strong> continua sendo a classificação do relatório.
            O marcador serve para mostrar visualmente a zona principal de atuação, inclusive lado e altura do campo.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Orientação: o gol adversário fica na parte de cima e o gol próprio na parte de baixo.
          </p>
        </div>
      </div>
    </div>
  )
}
export default function ReportEditor({
  initial,
  onSave,
  onBack,
  canEdit = true,
}) {
  const brand = useBrand()
  const [form, setForm] = useState(initial),
    [baseline, setBaseline] = useState(JSON.stringify(initial)),
    [tab, setTab] = useState('athlete'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [pdf, setPdf] = useState(''),
    [roster, setRoster] = useState([]),
    [search, setSearch] = useState(''),
    [candidates, setCandidates] = useState([])
  const formRef = useRef(form)
  formRef.current = form
  const dirty = JSON.stringify(form) !== baseline
  useUnsavedChanges(dirty)
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))
  const closePdf = useCallback(() => setPdf(''), [])
  useEffect(
    () => () => {
      if (pdf) URL.revokeObjectURL(pdf)
    },
    [pdf],
  )
  useEffect(() => {
    api('/api/cig/elenco')
      .then((body) => setRoster(body.players || []))
      .catch(() => setRoster([]))
  }, [])
  useEffect(() => {
    if (search.trim().length < 2) {
      setCandidates([])
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(
      () =>
        api(
          `/api/cig/buscar?q=${encodeURIComponent(search)}`,
          { signal: controller.signal },
        )
          .then((data) => setCandidates(data.jogadores || []))
          .catch(() => {}),
      350,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search])
  function leave() {
    if (
      dirty &&
      !window.confirm('Sair sem salvar as alterações deste relatório?')
    )
      return
    onBack()
  }
  async function save() {
    const message = validateRecord('reports', form)
    if (message) {
      setError(message)
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const saved = await onSave(form)
      setForm(saved)
      setBaseline(JSON.stringify(saved))
      setNotice('Relatório salvo na plataforma.')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function preview(download = false) {
    setBusy(true)
    setError('')
    try {
      const doc = await buildScoutingPdf(form, brand)
      if (download) doc.save(reportFilename(form))
      else setPdf(URL.createObjectURL(doc.output('blob')))
    } catch (e) {
      setError('Não foi possível gerar o PDF. ' + e.message)
    } finally {
      setBusy(false)
    }
  }
  async function attach(file) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const data = new FormData()
      data.append('recordId', form.id)
      data.append('file', file)
      const { asset } = await api('/api/cig/assets', {
        method: 'POST',
        body: data,
      })
      const updated = {
        ...formRef.current,
        attachments: [...(formRef.current.attachments || []), asset],
      }
      setForm(updated)
      setBaseline((old) =>
        JSON.stringify({
          ...JSON.parse(old),
          attachments: updated.attachments,
        }),
      )
      setNotice('PDF anexado ao relatório.')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function attachGenerated() {
    setBusy(true)
    setError('')
    try {
      const doc = await buildScoutingPdf(form, brand)
      await attach(
        new File([doc.output('blob')], reportFilename(form), {
          type: 'application/pdf',
        }),
      )
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function removeAsset(asset) {
    if (!window.confirm(`Excluir o anexo ${asset.name}?`)) return
    setBusy(true)
    setError('')
    try {
      await api(`/api/cig/assets?id=${asset.id}`, {
        method: 'DELETE',
      })
      const attachments = form.attachments.filter((a) => a.id !== asset.id)
      set('attachments', attachments)
      setBaseline((old) => JSON.stringify({ ...JSON.parse(old), attachments }))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const field = (label, key, type = 'text', extra = {}) => (
    <Field
      label={label}
      required={extra.required}
      hint={
        type === 'url' && form[key] && !safeUrl(form[key])
          ? 'Pode salvar assim. Corrija o endereço para o link aparecer no PDF.'
          : ''
      }
    >
      <input
        className={inputClass}
        type={type}
        value={form[key] ?? ''}
        onChange={(e) => set(key, e.target.value)}
        {...extra}
      />
    </Field>
  )
  const list = (key, max) => (
    <div className="space-y-3">
      {form[key].map((value, i) => (
        <div className="flex items-start gap-2" key={i}>
          <span className="pt-3 text-xs text-slate-400">
            {String(i + 1).padStart(2, '0')}
          </span>
          <div className="flex-1">
            <ExpandingTextarea
              aria-label={`${key === 'strengths' ? 'Qualidade' : 'Ponto de atenção'} ${i + 1}`}
              className={`${inputClass} min-h-20 resize-none overflow-hidden py-2 leading-6`}
              placeholder={
                key === 'strengths'
                  ? 'Passe vertical: encontra rupturas e acelera a jogada.'
                  : 'Presença na área: participa mais da criação do que da conclusão.'
              }
              value={value}
              onChange={(e) =>
                set(
                  key,
                  form[key].map((v, j) => (j === i ? e.target.value : v)),
                )
              }
            />
            <p className="text-right text-[11px] text-slate-400">
              {value.length} caracteres
            </p>
          </div>
          {form[key].length > (key === 'strengths' ? 3 : 2) && (
            <button
              type="button"
              aria-label={`Remover item ${i + 1}`}
              onClick={() =>
                set(
                  key,
                  form[key].filter((_, j) => j !== i),
                )
              }
              className="p-2 text-slate-400"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
      {form[key].length < max && (
        <Button
          variant="secondary"
          onClick={() => set(key, [...form[key], ''])}
        >
          <Plus size={14} />
          Adicionar item
        </Button>
      )}
    </div>
  )
  const comparisonPlayers = Array.isArray(form.comparisonPlayers)
    ? form.comparisonPlayers
    : []
  const comparisonOptions = roster
    .filter(
      (r) =>
        isSameSquadFunction(form.position, r.posicao) &&
        String(r.nome || '').trim() &&
        String(r.nome || '').trim().toLowerCase() !== String(form.name || '').trim().toLowerCase(),
    )
    .map((r) => ({
      value: r.nome,
      label: [r.nome, r.posicao, r.clube].filter(Boolean).join(' · '),
    }))
  const setComparisonPlayer = (index, value) => {
    const next = [...comparisonPlayers]
    next[index] = value
    set('comparisonPlayers', next.slice(0, 2))
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" onClick={leave}>
          <ArrowLeft size={16} />
          Acervo de relatórios
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-2 text-xs text-slate-500">
            {dirty
              ? 'Alterações não salvas'
              : form.id
                ? 'Salvo na plataforma'
                : 'Novo rascunho'}
          </span>
          <Button variant="secondary" onClick={() => preview()} disabled={busy}>
            <Eye size={16} />
            Prévia do PDF
          </Button>
          <Button
            variant="secondary"
            onClick={() => preview(true)}
            disabled={busy}
          >
            <Download size={16} />
            PDF
          </Button>
          {canEdit && (
            <Button onClick={save} disabled={busy}>
              <Save size={16} />
              {busy ? 'Aguarde…' : 'Salvar relatório'}
            </Button>
          )}
        </div>
      </div>
      <ErrorNotice message={error} />
      {notice && (
        <p role="status" className="mb-4 text-sm text-[var(--cig-accent)]">
          {notice}
        </p>
      )}
      <div className="mb-5 flex items-center gap-3">
        {form.photo && (
          <img
            src={form.photo}
            alt="Foto do atleta"
            className="h-14 w-12 rounded bg-[var(--cig-accent)] object-contain p-0.5"
          />
        )}
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {form.name || 'Novo relatório individual'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {[form.position, form.club, form.profile]
              .filter(Boolean)
              .join(' · ') || 'Identificação, leitura do jogo e decisão'}
          </p>
          {(form.decision !== 'Em avaliação' || form.impact) && (
            <div className="mt-2 inline-flex rounded bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[var(--cig-accent)]">
              {[form.decision !== 'Em avaliação' ? form.decision : '', form.impact]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'athlete', label: 'Identificação' },
          { value: 'reading', label: 'Leitura do atleta' },
          { value: 'decision', label: 'Encaixe e conclusão' },
          { value: 'data', label: 'Análise de dados' },
          {
            value: 'files',
            label: 'Anexos',
            count: form.attachments?.length || 0,
          },
        ]}
      />
      <fieldset disabled={!canEdit || busy} className="min-w-0">
        {tab === 'athlete' && (
          <Panel
            title="Quem é o atleta"
            detail="Foto e informações essenciais para situar a avaliação."
          >
            <div className="space-y-5 p-5">
              {canEdit && (
                <div className="max-w-xl">
                  <Field
                    label="Preencher identificação a partir da base"
                    hint="A descrição e a avaliação continuam sendo suas."
                  >
                    <input
                      className={inputClass}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Digite o nome do atleta…"
                    />
                  </Field>
                  {candidates.length > 0 && (
                    <div className="mt-1 max-h-52 overflow-y-auto border border-slate-200 bg-white">
                      {candidates.slice(0, 8).map((p, i) => (
                        <button
                          key={i}
                          className="block w-full border-b border-slate-100 p-3 text-left text-sm hover:bg-slate-50"
                          onClick={() => {
                            const detectedPosition = sourcePositionToReport(p.posicao)
                            setForm((f) => ({
                              ...f,
                              name: p.nome || f.name,
                              club: p.clube || f.club,
                              age: String(p.idade || f.age),
                              position: detectedPosition || f.position,
                              pitchPosition: detectedPosition
                                ? defaultPitchPosition(detectedPosition)
                                : f.pitchPosition,
                              recentMinutes:
                                p.minutos == null || p.minutos === ''
                                  ? f.recentMinutes
                                  : String(Math.round(Number(p.minutos))),
                              comparisonPlayers:
                                detectedPosition && detectedPosition !== f.position
                                  ? []
                                  : f.comparisonPlayers,
                            }))
                            setSearch('')
                            setCandidates([])
                          }}
                        >
                          {p.nome}
                          <span className="ml-2 text-xs text-slate-500">
                            {p.clube} · {p.posicao}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="grid gap-4 md:grid-cols-3">
                {field('Nome do atleta', 'name', 'text', { required: true })}
                {field('Clube atual', 'club')}
                <Select
                  label="Posição"
                  value={form.position}
                  onChange={(v) =>
                    setForm((prev) => ({
                      ...prev,
                      position: v,
                      pitchPosition: defaultPitchPosition(v),
                      comparisonPlayers: [],
                    }))
                  }
                  options={POSITIONS}
                />
                {field('Idade', 'age', 'number', { min: 12, max: 60 })}
                {field('Altura (m)', 'height', 'text', { placeholder: '1,76' })}
                <Select
                  label="Pé dominante"
                  value={form.foot}
                  onChange={(v) => set('foot', v)}
                  options={['Direito', 'Esquerdo', 'Ambidestro']}
                  all="Não informado"
                />
                {field('Situação contratual confirmada', 'contract')}
                {field('Minutagem recente (min)', 'recentMinutes', 'number', {
                  min: 0,
                  step: 1,
                  placeholder: 'Ex.: 742',
                })}
                {field('Temporada', 'season', 'number', {
                  min: 2000,
                  max: 2100,
                  required: true,
                })}
                {field('Data da avaliação', 'date', 'date')}
                {field('Perfil em uma palavra', 'profile', 'text', {
                  placeholder: 'Organizador, construtor, duelador…',
                })}
                {field('Perfil do atleta — link', 'profileUrl', 'url', {
                  placeholder: 'https://…',
                })}
                {field('Vídeo — link', 'videoUrl', 'url', {
                  placeholder: 'https://…',
                })}
              </div>
              <PitchPositionPicker
                position={form.position}
                value={form.pitchPosition}
                onChange={(value) => set('pitchPosition', value)}
                disabled={!canEdit || busy}
              />
              <p className="text-xs leading-5 text-slate-500">
                A minutagem recente entra no topo do PDF. Ao selecionar um atleta da Base de Ligas, o sistema preenche automaticamente o último total disponível; você pode corrigir manualmente antes de salvar.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-700">
                  <Upload size={15} />
                  Foto do atleta
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      if (file)
                        try {
                          set('photo', await photoData(file))
                        } catch (e) {
                          setError(e.message)
                        }
                      e.target.value = ''
                    }}
                  />
                </label>
                {form.photo && (
                  <Button variant="secondary" onClick={() => set('photo', '')}>
                    Remover foto
                  </Button>
                )}
                <span className="text-xs text-slate-500">
                  PNG, JPG ou WebP. O PDF preserva uma resolução maior e aplica o enquadramento automaticamente.
                </span>
              </div>
            </div>
          </Panel>
        )}
        {tab === 'reading' && (
          <div className="space-y-5">
            <Panel
              title="Como ele joga"
              detail="Descreva a função, as ações recorrentes e o contexto em que essas ações aparecem."
            >
              <div className="p-5">
                <ReportTextField
                  label="Descrição do atleta"
                  value={form.description}
                  onChange={(v) => set('description', v)}
                  rows={4}
                  hint="Faça o leitor imaginar o atleta com e sem bola. Evite repetir as qualidades abaixo."
                />
              </div>
            </Panel>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel
                title="Qualidades determinantes"
                detail="Use uma palavra-chave curta antes dos dois-pontos e explique o comportamento em texto normal."
              >
                <div className="p-5">{list('strengths', 4)}</div>
              </Panel>
              <Panel
                title="Pontos de atenção"
                detail="Use uma palavra-chave curta antes dos dois-pontos e registre a consequência no jogo."
              >
                <div className="p-5">{list('attention', 3)}</div>
              </Panel>
            </div>
          </div>
        )}
        {tab === 'decision' && (
          <div className="space-y-5">
            <Panel
              title="Encaixe e decisão"
              detail="Nível competitivo, potencial e papel no elenco são avaliações diferentes."
            >
              <div className="grid gap-5 p-5 md:grid-cols-2">
                <div className="md:col-span-2">
                  <ReportTextField
                    label="Encaixe no elenco"
                    value={form.fit}
                    onChange={(v) => set('fit', v)}
                    hint="Explique onde usar o atleta e de quais condições precisa. Evite repetir as qualidades já descritas."
                  />
                </div>
                <div className="md:col-span-2 border-y border-slate-200 py-4">
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Comparação estruturada com o elenco
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Selecione até dois atletas da mesma função. As referências vêm do campinho oficial do Elenco/TransferRoom.
                    </p>
                    {!comparisonOptions.length && (
                      <p className="mt-2 text-xs font-medium text-amber-700">
                        Nenhum atleta da mesma função está cadastrado no campinho. Cadastre o elenco no TransferRoom para liberar as referências.
                      </p>
                    )}
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Select
                      label="Referência 1"
                      value={comparisonPlayers[0] || ''}
                      onChange={(v) => setComparisonPlayer(0, v)}
                      options={comparisonOptions.filter(
                        (option) => option.value !== comparisonPlayers[1],
                      )}
                      all="Não selecionar"
                    />
                    <Select
                      label="Referência 2"
                      value={comparisonPlayers[1] || ''}
                      onChange={(v) => setComparisonPlayer(1, v)}
                      options={comparisonOptions.filter(
                        (option) => option.value !== comparisonPlayers[0],
                      )}
                      all="Não selecionar"
                    />
                    <ReportTextField
                      label="O que acrescenta"
                      value={form.comparisonAdds || ''}
                      onChange={(v) => set('comparisonAdds', v)}
                      rows={2}
                      hint="Qual comportamento ou recurso ele adiciona em relação às opções atuais?"
                    />
                    <ReportTextField
                      label="Onde oferece menos"
                      value={form.comparisonLess || ''}
                      onChange={(v) => set('comparisonLess', v)}
                      rows={2}
                      hint="Em qual aspecto as referências do elenco ainda entregam mais?"
                    />
                    <div className="md:col-span-2">
                      <ReportTextField
                        label="Disputa por espaço"
                        value={form.comparisonDispute || ''}
                        onChange={(v) => set('comparisonDispute', v)}
                        rows={2}
                        hint="Explique onde entra na rotação e a função em que compete por minutos."
                      />
                    </div>
                    {form.comparison &&
                      !form.comparisonAdds &&
                      !form.comparisonLess &&
                      !form.comparisonDispute && (
                        <div className="md:col-span-2">
                          <ReportTextField
                            label="Comparação anterior"
                            value={form.comparison}
                            onChange={(v) => set('comparison', v)}
                            rows={2}
                            hint="Campo mantido apenas para relatórios antigos. Migre o conteúdo para a comparação estruturada quando revisar este relatório."
                          />
                        </div>
                      )}
                  </div>
                </div>
                {field('Nível atual — sua avaliação', 'currentLevel', 'text', {
                  placeholder: 'Série C · disputa titularidade',
                })}
                {field('Potencial — sua avaliação', 'potential', 'text', {
                  placeholder: 'Série B · opção de elenco',
                })}
                {field(`Papel esperado no ${brand.clubShort}`, 'impact', 'text', {
                  placeholder: 'Disputar posição',
                })}
                <Select
                  label="Recomendação"
                  value={form.decision}
                  onChange={(v) => set('decision', v)}
                  options={DECISIONS}
                />
                <Select
                  label="Situação do relatório"
                  value={form.status}
                  onChange={(v) => set('status', v)}
                  options={REPORT_STATUS}
                />
                <div className="md:col-span-2">
                  <ReportTextField
                    label="Conclusão"
                    value={form.conclusion}
                    onChange={(v) => set('conclusion', v)}
                    hint="Feche a decisão em duas ou três linhas: por que avançar ou não e em quais condições tende a render."
                  />
                </div>
              </div>
            </Panel>
            <Panel
              title="Base da avaliação"
              detail="Dê sustentação à conclusão com amostra, recorte e fontes."
            >
              <div className="grid gap-4 p-5 md:grid-cols-3">
                {field('Autor', 'author')}
                <Field
                  label="Recorte observado"
                  hint="Se acompanhou uma competição inteira, registre o recorte, por exemplo: Série D · temporada 2026. Não é necessário informar o número exato de jogos."
                >
                  <input
                    className={inputClass}
                    type="text"
                    value={form.sample ?? ''}
                    onChange={(e) => set('sample', e.target.value)}
                    placeholder="Série D · temporada 2026"
                  />
                </Field>
                {field('Fontes', 'sources', 'text', {
                  placeholder: 'Vídeo integral, dados, observação presencial',
                })}
              </div>
            </Panel>
          </div>
        )}
        {tab === 'data' && (
          <Panel
            title="Página complementar · análise de dados"
            detail="Inclua apenas indicadores que ajudam a responder algo sobre a função do atleta."
          >
            <div className="space-y-5 p-5">
              <label className="flex items-center gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.dataPage}
                  onChange={(e) => set('dataPage', e.target.checked)}
                  className="h-4 w-4 accent-[var(--cig-accent)]"
                />
                Incluir análise de dados no PDF
              </label>
              {form.dataPage && (
                <>
                  <div className="grid gap-4 md:grid-cols-2">
                    {field(
                      'Atleta(s) ou grupo de referência',
                      'reference',
                      'text',
                      { placeholder: 'Jogadores da mesma função no elenco' },
                    )}
                    {roster.length > 0 ? (
                      <Select
                        label="Usar um atleta do planejamento como referência"
                        value=""
                        onChange={(v) => {
                          const p = roster.find((r) => r.id === v)
                          if (p) set('reference', `${p.name} · ${p.season}`)
                        }}
                        options={roster.map((r) => ({
                          value: r.id,
                          label: `${r.name} · ${r.position} · ${r.season}`,
                        }))}
                        all="Selecionar atleta"
                      />
                    ) : (
                      <p className="self-end text-xs leading-6 text-slate-500">
                        Informe a referência e confira se função, unidade e
                        recorte são comparáveis.
                      </p>
                    )}
                    {field('Amostra do atleta', 'athleteSample', 'text', {
                      placeholder: '18 jogos · 1.611 minutos',
                    })}
                    {field('Amostra da referência', 'referenceSample', 'text', {
                      placeholder: '20 jogos · 1.750 minutos',
                    })}
                    {field('Fonte dos dados', 'dataSource', 'text', {
                      placeholder: 'Wyscout / Sportsbase',
                    })}
                    {field(
                      'Período e competição de cada amostra',
                      'dataPeriod',
                      'text',
                      {
                        placeholder:
                          'Atleta: Série D 2026 · referência: Série C 2026',
                      },
                    )}
                  </div>
                  <div className="space-y-3">
                    {form.metrics.map((m, i) => (
                      <div
                        key={i}
                        className="grid items-end gap-3 border-t border-slate-200 pt-4 md:grid-cols-[2fr_1fr_1fr_1fr_auto]"
                      >
                        <Field label={`Indicador ${i + 1}`}>
                          <input
                            className={inputClass}
                            value={m.label}
                            onChange={(e) =>
                              set(
                                'metrics',
                                form.metrics.map((v, j) =>
                                  j === i ? { ...v, label: e.target.value } : v,
                                ),
                              )
                            }
                          />
                        </Field>
                        {[
                          ['Atleta', 'value'],
                          ['Referência', 'referenceValue'],
                        ].map(([label, key]) => (
                          <Field label={label} key={key}>
                            <input
                              className={inputClass}
                              inputMode="decimal"
                              value={m[key]}
                              onChange={(e) =>
                                set(
                                  'metrics',
                                  form.metrics.map((v, j) =>
                                    j === i
                                      ? { ...v, [key]: e.target.value }
                                      : v,
                                  ),
                                )
                              }
                            />
                          </Field>
                        ))}
                        <Select
                          label="Unidade"
                          value={m.unit}
                          onChange={(v) =>
                            set(
                              'metrics',
                              form.metrics.map((a, j) =>
                                j === i ? { ...a, unit: v } : a,
                              ),
                            )
                          }
                          options={['/90', '%', 'total', 'km/h']}
                        />
                        <Button
                          variant="secondary"
                          aria-label={`Remover indicador ${i + 1}`}
                          onClick={() =>
                            set(
                              'metrics',
                              form.metrics.filter((_, j) => j !== i),
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </Button>
                        <label className="flex items-center gap-2 text-xs text-slate-500 md:col-span-5">
                          <input
                            type="checkbox"
                            checked={!!m.lowerBetter}
                            onChange={(e) =>
                              set(
                                'metrics',
                                form.metrics.map((v, j) =>
                                  j === i
                                    ? { ...v, lowerBetter: e.target.checked }
                                    : v,
                                ),
                              )
                            }
                          />
                          Menor valor representa melhor resultado neste
                          indicador
                        </label>
                      </div>
                    ))}
                  </div>
                  {form.metrics.length < 8 && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        set('metrics', [
                          ...form.metrics,
                          {
                            label: '',
                            value: '',
                            referenceValue: '',
                            unit: '/90',
                            lowerBetter: false,
                          },
                        ])
                      }
                    >
                      <Plus size={15} />
                      Adicionar indicador
                    </Button>
                  )}
                  <ReportTextField
                    label="Leitura dos dados"
                    value={form.dataReading}
                    onChange={(v) => set('dataReading', v)}
                    hint="O que os números reforçam? O que ainda precisa ser validado no vídeo?"
                  />
                </>
              )}
            </div>
          </Panel>
        )}
      </fieldset>
      {tab === 'files' && (
        <Panel
          title="Anexos do relatório"
          detail="Guarde PDFs complementares e versões exportadas junto da avaliação."
        >
          <div className="space-y-4 p-5">
            {!form.id ? (
              <p className="text-sm text-slate-500">
                Salve o relatório para anexar arquivos.
              </p>
            ) : (
              <>
                {canEdit && (
                  <div className="flex flex-wrap gap-3">
                    <label
                      className={`inline-flex items-center gap-2 rounded-md border border-slate-200 px-4 py-2 text-sm ${busy ? 'opacity-40' : 'cursor-pointer'}`}
                    >
                      <Upload size={16} />
                      Anexar PDF
                      <input
                        type="file"
                        className="sr-only"
                        accept="application/pdf,.pdf"
                        disabled={busy}
                        onChange={(e) => {
                          attach(e.target.files?.[0])
                          e.target.value = ''
                        }}
                      />
                    </label>
                    <Button
                      variant="secondary"
                      onClick={attachGenerated}
                      disabled={busy || dirty}
                    >
                      <FileText size={16} />
                      Anexar PDF desta versão
                    </Button>
                  </div>
                )}
                <p className="text-xs text-slate-500">
                  Até 3 MB por PDF.{' '}
                  {dirty
                    ? 'Salve as alterações para anexar o PDF desta versão.'
                    : ''}
                </p>
                {(form.attachments || []).map((asset) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-3"
                    key={asset.id}
                  >
                    <a
                      className="flex items-center gap-2 text-sm text-[var(--cig-accent)]"
                      href={`/api/cig/assets?id=${asset.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileText size={17} />
                      {asset.name}
                    </a>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-400">
                        {Math.ceil(asset.size / 1024)} KB
                      </span>
                      <a
                        aria-label={`Baixar ${asset.name}`}
                        href={`/api/cig/assets?id=${asset.id}&download=1`}
                        className="p-2"
                      >
                        <Download size={16} />
                      </a>
                      {canEdit && (
                        <button
                          disabled={busy}
                          onClick={() => removeAsset(asset)}
                          aria-label={`Excluir ${asset.name}`}
                          className="p-2 text-slate-400"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!form.attachments?.length && (
                  <p className="py-5 text-sm text-slate-500">
                    Nenhum PDF anexado.
                  </p>
                )}
              </>
            )}
          </div>
        </Panel>
      )}
      <p className="mt-5 text-xs text-slate-400">
        {form.id
          ? `Criado em ${fmtDate(form.createdAt)} · Atualizado em ${fmtDate(form.updatedAt)}`
          : 'Você pode salvar com campos em branco, inclusive como Concluído. Os textos são salvos por inteiro. Nome e temporada são obrigatórios.'}
      </p>
      {pdf && (
        <Modal
          title="Prévia do PDF"
          description="Esta é a mesma versão que será baixada."
          onClose={closePdf}
          width="max-w-5xl"
        >
          <div className="p-4">
            <a
              className="mb-3 inline-flex text-sm text-[var(--cig-accent)]"
              href={pdf}
              download={reportFilename(form)}
            >
              Baixar PDF
            </a>
            <iframe
              title="Relatório em PDF"
              src={pdf}
              className="h-[72vh] w-full border border-slate-200"
            />
          </div>
        </Modal>
      )}
    </>
  )
}
