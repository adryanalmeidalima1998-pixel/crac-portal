// @ts-nocheck
// Trazido do CIG (Guarani) e adaptado à plataforma: marca do ambiente e APIs por cliente.
// Shared vocabulary for the new scouting workflow. No legacy ratings or automatic verdicts.
export const POSITIONS = ['GOL', 'ZAG', 'LD', 'LE', 'VOL', 'MEI', 'EXT', 'CA']
export const DECISIONS = [
  'Em avaliação',
  'Observar mais',
  'Monitorar',
  'Avançar',
  'Contratar',
  'Arquivar',
]
export const REPORT_STATUS = ['Rascunho', 'Concluído', 'Arquivado']

// Coordenadas normalizadas do campinho do relatório.
// x: 0 = esquerda / 1 = direita; y: 0 = gol adversário / 1 = gol próprio.
const DEFAULT_PITCH_POSITIONS = {
  GOL: { x: 0.5, y: 0.91 },
  ZAG: { x: 0.5, y: 0.75 },
  LD: { x: 0.84, y: 0.7 },
  LE: { x: 0.16, y: 0.7 },
  VOL: { x: 0.5, y: 0.59 },
  MEI: { x: 0.5, y: 0.43 },
  EXT: { x: 0.82, y: 0.3 },
  CA: { x: 0.5, y: 0.15 },
}

export function defaultPitchPosition(position) {
  const point = DEFAULT_PITCH_POSITIONS[String(position || '').toUpperCase()] || DEFAULT_PITCH_POSITIONS.MEI
  return { ...point }
}

export function normalizePitchPosition(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const x = Number(value.x)
  const y = Number(value.y)
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1)
    return null
  return { x, y }
}

export function resolvePitchPosition(position, value) {
  return normalizePitchPosition(value) || defaultPitchPosition(position)
}
export const MATCH_STATUS = [
  'A observar',
  'Em análise',
  'Concluída',
  'Cancelada',
]
export const ROSTER_STATUS = [
  'A definir',
  'Permanência',
  'Renovação',
  'Negociação',
  'Saída',
]
export const EVENT_TYPES = [
  'Observação',
  'Reunião',
  'Prazo',
  'Jogo',
  'Treino',
  'Outro',
]
// Editorial guidance only: these lengths must never truncate or block report text.
export const LIMITS = {
  description: 650,
  fit: 320,
  comparison: 320,
  conclusion: 420,
  strength: 150,
  attention: 170,
}
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const year = () => String(new Date().getFullYear())
export const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
export const includes = (q, ...values) =>
  fold(values.join(' ')).includes(fold(q))
export const fmtDate = (value) =>
  value
    ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString(
        'pt-BR',
      )
    : '—'
export const numberValue = (value) =>
  value == null || String(value).trim() === ''
    ? null
    : Number(String(value).replace(',', '.'))
export const fmtNumber = (value) =>
  numberValue(value) == null || !Number.isFinite(numberValue(value))
    ? '—'
    : numberValue(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
export function safeUrl(value) {
  if (!value) return ''
  value = String(value).trim()
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^https?:/i.test(value)) return ''
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
    return ['http:', 'https:'].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : ''
  } catch {
    return ''
  }
}
export function blankReport(author = 'Adryan Almeida') {
  return {
    name: '',
    club: '',
    position: 'MEI',
    age: '',
    height: '',
    foot: '',
    contract: '',
    recentMinutes: '',
    pitchPosition: defaultPitchPosition('MEI'),
    profile: '',
    profileUrl: '',
    videoUrl: '',
    photo: '',
    date: today(),
    season: year(),
    author,
    status: 'Rascunho',
    decision: 'Em avaliação',
    currentLevel: '',
    potential: '',
    impact: '',
    description: '',
    strengths: ['', '', ''],
    attention: ['', ''],
    fit: '',
    comparison: '',
    comparisonPlayers: [],
    comparisonAdds: '',
    comparisonLess: '',
    comparisonDispute: '',
    conclusion: '',
    sources: '',
    sample: '',
    observationId: '',
    dataPage: false,
    reference: '',
    athleteSample: '',
    referenceSample: '',
    dataSource: '',
    dataPeriod: '',
    dataReading: '',
    metrics: [],
  }
}
export function validateRecord(kind, d) {
  if (!d || typeof d !== 'object' || Array.isArray(d))
    return 'Registro inválido.'
  const required =
    kind === 'reports' || kind === 'roster'
      ? ['name', 'season']
      : kind === 'events'
        ? ['title', 'date']
        : ['home', 'away', 'date']
  for (const key of required)
    if (!String(d[key] || '').trim()) return 'Preencha os campos obrigatórios.'
  if (d.season && !/^\d{4}$/.test(d.season))
    return 'Informe a temporada com quatro dígitos.'
  for (const key of ['date', 'contractEnd', 'watchDate'])
    if (d[key]) {
      const date = new Date(`${d[key]}T12:00:00Z`)
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(d[key]) ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== d[key]
      )
        return 'Informe uma data válida.'
    }
  if (
    ['time', 'watchTime'].some(
      (key) => d[key] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d[key]),
    )
  )
    return 'Horário inválido.'
  for (const key of [
    'name',
    'home',
    'away',
    'title',
    'club',
    'author',
    'observer',
    'owner',
    'competition',
    'country',
    'profileUrl',
    'videoUrl',
    'url',
    'sample',
    'sources',
    'dataSource',
    'dataPeriod',
    'reference',
    'athleteSample',
    'referenceSample',
  ])
    if (
      d[key] &&
      (typeof d[key] !== 'string' ||
        (kind !== 'reports' && d[key].length > 300))
    )
      return 'Um campo excede o limite de 300 caracteres.'
  // Reports may keep unfinished link text. PDF links still pass through safeUrl.
  if (kind !== 'reports')
    for (const key of ['profileUrl', 'videoUrl', 'url'])
      if (d[key] && !safeUrl(d[key])) return 'Use um link http ou https válido.'
  if (kind === 'roster' && !POSITIONS.includes(d.position))
    return 'Selecione uma posição válida.'
  if (kind === 'observations') {
    if (!Array.isArray(d.players) || d.players.length > 50)
      return 'Use até 50 atletas por observação.'
    if (
      d.players.some(
        (p) =>
          !p || typeof p !== 'object' || !p.id || !String(p.name || '').trim(),
      )
    )
      return 'Preencha o nome de todos os atletas anotados.'
    if (
      d.status === 'Concluída' &&
      (!String(d.objective || '').trim() || !String(d.summary || '').trim())
    )
      return 'Para concluir, registre o objetivo e a síntese da observação.'
    for (const key of ['context', 'onBall', 'offBall', 'summary'])
      if (String(d[key] || '').length > 1200)
        return 'Resuma as notas em até 1.200 caracteres por campo.'
  }
  if (kind === 'events' && !EVENT_TYPES.includes(d.type))
    return 'Selecione um tipo de compromisso válido.'
  if (kind === 'reports') {
    if (!POSITIONS.includes(d.position)) return 'Selecione uma posição válida.'
    if (
      d.recentMinutes != null &&
      String(d.recentMinutes).trim() !== '' &&
      (!Number.isFinite(Number(String(d.recentMinutes).replace(',', '.'))) ||
        Number(String(d.recentMinutes).replace(',', '.')) < 0)
    )
      return 'Informe a minutagem recente com um número válido.'
    if (
      d.pitchPosition != null &&
      !normalizePitchPosition(d.pitchPosition)
    )
      return 'Selecione uma posição válida no campinho.'
    if (
      d.photo &&
      !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(d.photo)
    )
      return 'Envie uma foto PNG ou JPG válida.'
    for (const key of [
      'currentLevel',
      'potential',
      'impact',
      'dataReading',
      'description',
      'profile',
      'fit',
      'comparison',
      'comparisonAdds',
      'comparisonLess',
      'comparisonDispute',
      'conclusion',
    ])
      if (d[key] != null && typeof d[key] !== 'string')
        return 'Preencha os campos de análise com texto.'
    if (!REPORT_STATUS.includes(d.status) || !DECISIONS.includes(d.decision))
      return 'Situação ou recomendação inválida.'
    if (
      d.comparisonPlayers != null &&
      (!Array.isArray(d.comparisonPlayers) ||
        d.comparisonPlayers.length > 2 ||
        d.comparisonPlayers.some((name) => typeof name !== 'string'))
    )
      return 'Selecione até dois atletas para comparação.'
    if (
      !Array.isArray(d.strengths) ||
      d.strengths.length > 4 ||
      d.strengths.some((s) => typeof s !== 'string')
    )
      return 'Use até quatro qualidades.'
    if (
      !Array.isArray(d.attention) ||
      d.attention.length > 3 ||
      d.attention.some((s) => typeof s !== 'string')
    )
      return 'Use até três pontos de atenção.'
    if (!Array.isArray(d.metrics) || d.metrics.length > 8)
      return 'Use até oito indicadores.'
    for (const m of d.metrics) {
      if (
        !m ||
        typeof m !== 'object' ||
        typeof m.label !== 'string' ||
        !['/90', '%', 'total', 'km/h'].includes(m.unit)
      )
        return 'Indicador inválido.'
      for (const key of ['value', 'referenceValue'])
        if (
          numberValue(m[key]) != null &&
          (!Number.isFinite(numberValue(m[key])) || numberValue(m[key]) < 0)
        )
          return 'Os indicadores devem ser números iguais ou maiores que zero.'
      if (
        m.unit === '%' &&
        [m.value, m.referenceValue].some((v) => numberValue(v) > 100)
      )
        return 'Percentuais devem estar entre zero e cem.'
    }
    // The analyst chooses the status; incomplete analysis never blocks saving.
  }
  if (kind === 'observations' && !MATCH_STATUS.includes(d.status))
    return 'Situação de observação inválida.'
  if (kind === 'roster' && !ROSTER_STATUS.includes(d.status))
    return 'Situação do atleta inválida.'
  if (
    kind === 'events' &&
    !['Agendado', 'Concluído', 'Cancelado'].includes(d.status)
  )
    return 'Situação do compromisso inválida.'
  return ''
}
export async function api(url, options = {}) {
  const response = await fetch(url, { cache: 'no-store', ...options })
  const body = await response
    .json()
    .catch(() => ({ error: 'Não foi possível ler a resposta da plataforma.' }))
  if (!response.ok)
    throw new Error(body.error || 'Não foi possível concluir a operação.')
  return body
}
