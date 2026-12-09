// @ts-nocheck
// Trazido do CIG (Guarani) e adaptado à plataforma: marca do ambiente e APIs por cliente.
import { jsPDF } from 'jspdf'
import { prepareReportPhoto } from './report-photo'
import {
  fmtDate,
  fmtNumber,
  numberValue,
  safeUrl,
  resolvePitchPosition,
} from '../shared/workspace'

import { hexToRgb, shade, tint } from '../brand'

// Paleta do PDF: deriva da cor do clube (definida em buildScoutingPdf).
let C = {
  green: [0, 102, 51],
  forest: [8, 57, 39],
  ink: [24, 33, 48],
  muted: [96, 108, 124],
  line: [214, 221, 230],
  mint: [240, 244, 248],
  paper: [248, 249, 250],
  sand: [248, 245, 236],
  gold: [179, 152, 91],
  white: [255, 255, 255],
}
const PT = 25.4 / 72
const LEFT = 14
const WIDTH = 182
const CONTENT_TOP = 26
const CONTENT_BOTTOM = 278
const PHOTO_WIDTH = 34
const PHOTO_HEIGHT = 42
const PITCH_WIDTH = 27
const PITCH_HEIGHT = 42
const VISUAL_GAP = 4
const clean = (s) =>
  String(s ?? '')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\u0009\u000a\u000d\u0020-\u00ff]/g, '')
    .trim()
const present = (s) => clean(s) || 'Não informado'
const REPORT_POSITION_LABELS = {
  GOL: 'GOLEIRO',
  ZAG: 'ZAGUEIRO',
  LD: 'LATERAL DIREITO',
  LE: 'LATERAL ESQUERDO',
  VOL: 'VOLANTE',
  MEI: 'MEIA / MEIO-CAMPISTA',
  EXT: 'EXTREMO',
  CA: 'CENTROAVANTE',
}
const positionDisplay = (value) => {
  const code = clean(value).toUpperCase()
  const label = REPORT_POSITION_LABELS[code]
  return label ? `${label} (${code})` : present(value)
}
const readableCase = (value) => {
  const source = clean(value)
  if (!source) return ''
  const letters = source.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []
  const lower = source.match(/[a-zà-öø-ÿ]/g) || []
  if (letters.length < 6 || lower.length > letters.length * 0.12) return source
  let text = source.toLocaleLowerCase('pt-BR')
  text = text.replace(/(^|[.!?]\s+)([a-zà-öø-ÿ])/g, (m, lead, char) =>
    `${lead}${char.toLocaleUpperCase('pt-BR')}`,
  )
  return text
    .replace(/\bsérie ([abcd])\b/gi, (_, level) => `Série ${level.toUpperCase()}`)
    .replace(/\bgps\b/gi, 'GPS')
    .replace(/\bxg\b/gi, 'xG')
    .replace(/\bxa\b/gi, 'xA')
}
const presentBody = (s) => readableCase(s) || 'Não informado'
const itemsOf = (values) => (values || []).map(readableCase).filter(Boolean)
const comparisonSummary = (r) => {
  const players = (Array.isArray(r.comparisonPlayers) ? r.comparisonPlayers : [])
    .map(clean)
    .filter(Boolean)
    .slice(0, 2)
  const parts = []
  const sentence = (value) => {
    const text = readableCase(value).replace(/\s+$/g, '')
    return text && !/[.!?]$/.test(text) ? `${text}.` : text
  }
  if (players.length) parts.push(`Referências: ${players.join(' e ')}.`)
  if (clean(r.comparisonAdds)) parts.push(`Acrescenta: ${sentence(r.comparisonAdds)}`)
  if (clean(r.comparisonLess)) parts.push(`Oferece menos: ${sentence(r.comparisonLess)}`)
  if (clean(r.comparisonDispute)) parts.push(`Disputa por espaço: ${sentence(r.comparisonDispute)}`)
  return parts.join(' ') || readableCase(r.comparison)
}

async function loadImage(url) {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const blob = await response.blob()
    return await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}
let fontsPromise
async function loadFonts() {
  if (!fontsPromise)
    fontsPromise = Promise.all(
      ['/brand/cig/fonts/CIGSans-Regular.ttf', '/brand/cig/fonts/CIGSans-Bold.ttf'].map(
        async (url) => {
          const response = await fetch(url)
          if (!response.ok)
            throw new Error(
              'Não foi possível carregar a fonte do relatório. Atualize a página e tente novamente.',
            )
          const blob = await response.blob()
          return new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result).split(',')[1])
            reader.onerror = reject
            reader.readAsDataURL(blob)
          })
        },
      ),
    ).catch((e) => {
      fontsPromise = null
      throw e
    })
  return fontsPromise
}

export async function buildScoutingPdf(r, brand) {
  const accent = brand?.accent || '#1E3A5F'
  C = {
    ...C,
    green: hexToRgb(accent),
    forest: hexToRgb(shade(accent, 0.45)),
    line: hexToRgb(tint(accent, 0.8)),
    mint: hexToRgb(tint(accent, 0.93)),
  }
  const clubName = (brand?.clubName || '').toLocaleUpperCase('pt-BR')
  const clubShort = brand?.clubShort || ''
  const doc = new jsPDF({
    unit: 'mm',
    format: 'a4',
    compress: false,
    putOnlyUsedFonts: true,
    precision: 16,
    floatPrecision: 16,
  })
  const [regular, bold] = await loadFonts()
  doc.addFileToVFS('CIGSans-Regular.ttf', regular)
  doc.addFont('CIGSans-Regular.ttf', 'CIGSans', 'normal')
  doc.addFileToVFS('CIGSans-Bold.ttf', bold)
  doc.addFont('CIGSans-Bold.ttf', 'CIGSans', 'bold')
  doc.setProperties({
    title: `${r.name || 'Atleta'} - Relatório de scouting`,
    author: r.author || `Scouting ${clubShort}`,
    subject: 'Avaliação individual de atleta',
  })
  const logo = brand?.crest ? await loadImage(brand.crest) : null
  // The editor already prepares the photo on upload. Reusing the saved bytes here
  // avoids a second JPEG encode when the PDF is generated.
  const photo = /^data:image\/(jpeg|png);base64,/.test(r.photo || '')
    ? r.photo
    : null
  const comparisonText = comparisonSummary(r)
  const recommendationText = [
    r.decision && r.decision !== 'Em avaliação' ? readableCase(r.decision) : '',
    clean(r.impact) ? readableCase(r.impact) : '',
  ]
    .filter(Boolean)
    .join(' · ')

  function measure(
    value,
    width,
    size = 9.4,
    weight = 'normal',
    leading = 1.24,
  ) {
    doc.setFont('CIGSans', weight)
    doc.setFontSize(size)
    const lines = doc.splitTextToSize(clean(value), width)
    return {
      lines,
      size,
      weight,
      leading,
      height: lines.length * size * PT * leading,
    }
  }
  function draw(block, x, y, color = C.ink) {
    doc.setFont('CIGSans', block.weight)
    doc.setFontSize(block.size)
    doc.setTextColor(...color)
    doc.text(block.lines, x, y + block.size * PT * 0.88, {
      lineHeightFactor: block.leading,
    })
  }
  function measureLabeled(value, width, size = 9, leading = 1.24) {
    const normalized = readableCase(value)
    const colon = normalized.indexOf(':')
    if (colon <= 0 || colon > 52) {
      const plain = measure(normalized, width, size, 'normal', leading)
      return { plain, height: plain.height }
    }
    const label = normalized.slice(0, colon + 1).trim()
    const body = normalized.slice(colon + 1).trim()
    doc.setFont('CIGSans', 'bold')
    doc.setFontSize(size)
    const labelWidth = doc.getTextWidth(label)
    doc.setFont('CIGSans', 'normal')
    const spaceWidth = body ? doc.getTextWidth(' ') : 0
    const firstLimit = Math.max(0, width - labelWidth - spaceWidth)
    const words = body ? body.split(/\s+/).filter(Boolean) : []
    let firstBody = ''
    const remaining = [...words]
    while (remaining.length) {
      const candidate = firstBody
        ? `${firstBody} ${remaining[0]}`
        : remaining[0]
      if (doc.getTextWidth(candidate) > firstLimit) break
      firstBody = candidate
      remaining.shift()
    }
    const lines = []
    let current = ''
    for (const word of remaining) {
      const candidate = current ? `${current} ${word}` : word
      if (!current || doc.getTextWidth(candidate) <= width) {
        current = candidate
      } else {
        lines.push(current)
        current = word
      }
    }
    if (current) lines.push(current)
    const lineCount = 1 + lines.length
    return {
      label,
      labelWidth,
      spaceWidth,
      firstBody,
      lines,
      size,
      leading,
      height: lineCount * size * PT * leading,
    }
  }
  function drawLabeled(block, x, y, color = C.ink) {
    if (block.plain) return draw(block.plain, x, y, color)
    const baseline = y + block.size * PT * 0.88
    const lineStep = block.size * PT * block.leading
    doc.setFontSize(block.size)
    doc.setTextColor(...color)
    doc.setFont('CIGSans', 'bold')
    doc.text(block.label, x, baseline)
    if (block.firstBody) {
      doc.setFont('CIGSans', 'normal')
      doc.text(block.firstBody, x + block.labelWidth + block.spaceWidth, baseline)
    }
    doc.setFont('CIGSans', 'normal')
    block.lines.forEach((line, index) =>
      doc.text(line, x, baseline + lineStep * (index + 1)),
    )
  }
  function text(
    value,
    x,
    y,
    size = 9,
    color = C.ink,
    weight = 'normal',
    options = {},
  ) {
    doc.setFont('CIGSans', weight)
    doc.setFontSize(size)
    doc.setTextColor(...color)
    doc.text(clean(value), x, y + size * PT * 0.88, options)
  }
  function box(x, y, width, height, fill, stroke) {
    doc.setFillColor(...fill)
    if (stroke) {
      doc.setDrawColor(...stroke)
      doc.setLineWidth(0.22)
    }
    doc.roundedRect(x, y, width, height, 1.3, 1.3, stroke ? 'FD' : 'F')
  }
  function rule(x, y, width, color = C.line) {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.25)
    doc.line(x, y, x + width, y)
  }
  function containedImage(data, x, y, width, height) {
    if (!data) return
    try {
      const p = doc.getImageProperties(data)
      const ratio = Math.min(width / p.width, height / p.height)
      const w = p.width * ratio,
        h = p.height * ratio
      doc.addImage(
        data,
        p.fileType,
        x + (width - w) / 2,
        y + (height - h) / 2,
        w,
        h,
        undefined,
        'NONE',
      )
    } catch {}
  }
  function drawPitch(x, y, width, height, position, savedPoint) {
    const point = resolvePitchPosition(position, savedPoint)
    const inset = 1.7
    const fieldX = x + inset
    const fieldY = y + inset
    const fieldW = width - inset * 2
    const fieldH = height - inset * 2
    const midX = fieldX + fieldW / 2
    const midY = fieldY + fieldH / 2

    doc.setFillColor(11, 116, 71)
    doc.setDrawColor(...C.forest)
    doc.setLineWidth(0.35)
    doc.roundedRect(x, y, width, height, 1.2, 1.2, 'FD')

    doc.setDrawColor(238, 248, 242)
    doc.setLineWidth(0.28)
    doc.rect(fieldX, fieldY, fieldW, fieldH, 'S')
    doc.line(fieldX, midY, fieldX + fieldW, midY)
    doc.circle(midX, midY, Math.min(fieldW * 0.13, fieldH * 0.085), 'S')
    doc.setFillColor(238, 248, 242)
    doc.circle(midX, midY, 0.42, 'F')

    const penaltyW = fieldW * 0.56
    const penaltyH = fieldH * 0.16
    const sixW = fieldW * 0.28
    const sixH = fieldH * 0.07
    const penaltyX = midX - penaltyW / 2
    const sixX = midX - sixW / 2
    doc.rect(penaltyX, fieldY, penaltyW, penaltyH, 'S')
    doc.rect(sixX, fieldY, sixW, sixH, 'S')
    doc.circle(midX, fieldY + penaltyH * 0.6, 0.36, 'F')
    doc.rect(penaltyX, fieldY + fieldH - penaltyH, penaltyW, penaltyH, 'S')
    doc.rect(sixX, fieldY + fieldH - sixH, sixW, sixH, 'S')
    doc.circle(midX, fieldY + fieldH - penaltyH * 0.6, 0.36, 'F')

    const goalW = fieldW * 0.22
    const goalX = midX - goalW / 2
    doc.rect(goalX, y + 0.55, goalW, 1.15, 'S')
    doc.rect(goalX, y + height - 1.7, goalW, 1.15, 'S')

    const markerX = x + point.x * width
    const markerY = y + point.y * height
    doc.setFillColor(...C.gold)
    doc.setDrawColor(...C.white)
    doc.setLineWidth(0.65)
    doc.circle(markerX, markerY, 2.45, 'FD')
    doc.setFillColor(...C.forest)
    doc.circle(markerX, markerY, 0.72, 'F')
  }

  function header(subtitle) {
    doc.setFillColor(...C.forest)
    doc.rect(0, 0, 210, 21, 'F')
    doc.setFillColor(...C.gold)
    doc.rect(0, 21, 210, 0.65, 'F')
    if (logo) {
      box(LEFT, 3, 13, 15, C.white)
      containedImage(logo, LEFT + 1, 4, 11, 13)
    }
    text(clean(clubName), logo ? 31 : LEFT, 5.1, 10, C.white, 'bold')
    text(
      'Scouting e análise de mercado',
      logo ? 31 : LEFT,
      11.4,
      7.8,
      hexToRgb(tint(accent, 0.7)),
    )
    text(subtitle, 196, 5.1, 8, C.white, 'bold', { align: 'right' })
    text(
      `${fmtDate(r.date)}  |  ${present(r.season)}`,
      196,
      11.4,
      7.8,
      [196, 218, 204],
      'normal',
      { align: 'right' },
    )
  }
  function label(value, x, y, color = C.green) {
    doc.setFillColor(...color)
    doc.rect(x, y + 0.2, 1, 3, 'F')
    text(value, x + 3, y, 7.8, color, 'bold')
  }
  function linkButton(value, url, x, y, width) {
    const href = safeUrl(url)
    box(x, y, width, 7, href ? C.green : C.paper, href ? undefined : C.line)
    text(
      href ? value : `${value} pendente`,
      x + 3,
      y + 2,
      7.1,
      href ? C.white : C.muted,
      href ? 'bold' : 'normal',
    )
    if (href) {
      // A real PDF URI annotation covers the whole button, not just its caption.
      doc.link(x, y, width, 7, { url: href })
      doc.setDrawColor(...C.white)
      doc.setLineWidth(0.3)
      doc.line(x + width - 6, y + 4.8, x + width - 3.2, y + 2)
      doc.line(x + width - 5.7, y + 2, x + width - 3.2, y + 2)
      doc.line(x + width - 3.2, y + 2, x + width - 3.2, y + 4.5)
    }
  }

  // Measure every section before drawing. Only the optional data page can add a page.
  function summaryLayout(size) {
    const gap = 3
    const pad = 3.2
    const heading = 5.3
    const leftWidth = 96,
      rightWidth = WIDTH - leftWidth - gap
    const visualWidth = PITCH_WIDTH + (photo ? VISUAL_GAP + PHOTO_WIDTH : 0)
    const identityWidth = WIDTH - visualWidth - 6
    const name = measure(
      r.name || 'Nome do atleta',
      identityWidth,
      Math.min(21, size * 2.15),
      'bold',
      1.06,
    )
    const position = measure(
      `POSIÇÃO  ·  ${positionDisplay(r.position)}`,
      identityWidth,
      Math.max(8.2, size + 0.25),
      'bold',
    )
    const club = measure(
      r.club ? `CLUBE  ·  ${clean(r.club)}` : 'CLUBE  ·  Não informado',
      identityWidth,
      Math.max(7.8, size - 0.2),
      'bold',
    )
    const details = measure(
      [
        r.age ? `${r.age} anos` : '',
        r.height ? `${r.height} m` : '',
        r.foot,
        r.contract ? `Contrato: ${r.contract}` : '',
      ]
        .filter(Boolean)
        .join('  ·  '),
      identityWidth,
      size - 1,
    )
    const profile = measure(
      `PERFIL  /  ${present(r.profile)}`,
      identityWidth,
      size - 0.5,
      'bold',
    )
    const positionOffset = name.height + 1.3
    const clubOffset = positionOffset + position.height + 0.8
    const recommendationOffset = clubOffset + club.height + 2.3
    const recommendationHeight = recommendationText ? 6.8 : 0
    const detailsOffset = recommendationOffset + recommendationHeight + (recommendationText ? 1.3 : 0)
    const profileOffset = detailsOffset + details.height + 3
    const linksOffset = profileOffset + profile.height + 2
    const identityHeight = Math.max(PITCH_HEIGHT, photo ? PHOTO_HEIGHT : 0, linksOffset + 7)
    const recentMinutes = numberValue(r.recentMinutes)
    const levelItems = [
      ['POSIÇÃO', positionDisplay(r.position)],
      ['MINUTAGEM RECENTE', recentMinutes == null ? 'Não informado' : `${fmtNumber(recentMinutes)} min`],
      ['NÍVEL ATUAL', r.currentLevel],
      ['POTENCIAL', r.potential],
    ]
    const levelWidth = (WIDTH - pad * 2) / levelItems.length
    const levels = levelItems.map(([title, value]) => ({
      title,
      block: measure(present(value), levelWidth - 5, Math.max(7.2, size - 0.55), 'bold'),
    }))
    const levelNote = measure(
      'Avaliação do scout',
      WIDTH - 2 * pad,
      size - 2,
    )
    const levelHeight =
      pad * 2 +
      5 +
      Math.max(...levels.map((v) => v.block.height)) +
      2 +
      levelNote.height
    const description = measure(presentBody(r.description), WIDTH, size)
    const makeList = (values, width) => {
      const entries = itemsOf(values)
      return (entries.length ? entries : ['Não registrado']).map((value) =>
        measureLabeled(value, width - 2 * pad - 6, size - 0.4),
      )
    }
    const strengths = makeList(r.strengths, leftWidth),
      attention = makeList(r.attention, rightWidth)
    const listHeight = (values) =>
      values.reduce((h, v) => h + v.height, 0) + (values.length - 1) * 2.2
    const traitsHeight =
      pad * 2 + heading + Math.max(listHeight(strengths), listHeight(attention))
    const fitWidth = 104
    let fit = measure(presentBody(r.fit), fitWidth - 2 * pad, size - 0.3)
    let comparison = measure(
      presentBody(comparisonText),
      WIDTH - fitWidth - gap - 2 * pad,
      size - 0.3,
    )
    let fitHeight = pad * 2 + heading + Math.max(fit.height, comparison.height)
    const wideFit = measure(presentBody(r.fit), WIDTH - 2 * pad, size - 0.3)
    const wideComparison = measure(
      presentBody(comparisonText),
      WIDTH - 2 * pad,
      size - 0.3,
    )
    const stackedHeight =
      pad * 2 + heading * 2 + gap + wideFit.height + wideComparison.height
    const fitStacked = stackedHeight < fitHeight
    if (fitStacked) {
      fit = wideFit
      comparison = wideComparison
      fitHeight = stackedHeight
    }
    const conclusion = measure(presentBody(r.conclusion), WIDTH - 2 * pad, size)
    const conclusionHeight = pad * 2 + heading + conclusion.height
    const evidence = measure(
      [
        r.sample ? `Recorte: ${r.sample}` : '',
        r.sources ? `Fontes: ${r.sources}` : '',
      ]
        .filter(Boolean)
        .join('  |  ') || 'Recorte e fontes não informados.',
      WIDTH,
      Math.max(7, size - 1.5),
    )
    const height =
      identityHeight +
      levelHeight +
      heading +
      description.height +
      traitsHeight +
      fitHeight +
      conclusionHeight +
      5 +
      evidence.height +
      gap * 6
    return {
      size,
      gap,
      pad,
      heading,
      leftWidth,
      rightWidth,
      name,
      position,
      club,
      details,
      profile,
      identityHeight,
      positionOffset,
      clubOffset,
      recommendationOffset,
      recommendationHeight,
      detailsOffset,
      profileOffset,
      linksOffset,
      levels,
      levelWidth,
      levelNote,
      levelHeight,
      description,
      strengths,
      attention,
      traitsHeight,
      fitWidth,
      fit,
      comparison,
      fitHeight,
      fitStacked,
      conclusion,
      conclusionHeight,
      evidence,
      height,
    }
  }
  function fitLayout(makeLayout) {
    let layout
    for (let size = 9.8; size >= 7.4; size -= 0.15) {
      layout = makeLayout(size)
      if (layout.height <= CONTENT_BOTTOM - CONTENT_TOP) return layout
    }
    // Preserve longer saved texts too; never use substring/ellipsis to make them fit.
    let size = 7.25
    while (layout.height > CONTENT_BOTTOM - CONTENT_TOP && size >= 4) {
      layout = makeLayout(size)
      size -= 0.15
    }
    if (layout.height > CONTENT_BOTTOM - CONTENT_TOP)
      throw new Error(
        'O conteúdo excede uma página. Resuma os textos mais longos antes de exportar.',
      )
    return layout
  }

  header('AVALIAÇÃO INDIVIDUAL')
  const s = fitLayout(summaryLayout)
  // Distribute spare space between sections, keeping the conclusion near the base.
  const gap =
    s.gap + Math.min(1.5, (CONTENT_BOTTOM - CONTENT_TOP - s.height) / 6)
  let y = CONTENT_TOP
  draw(s.name, LEFT, y, C.forest)
  draw(s.position, LEFT, y + s.positionOffset, C.green)
  draw(s.club, LEFT, y + s.clubOffset, C.muted)
  if (recommendationText) {
    doc.setFont('CIGSans', 'bold')
    doc.setFontSize(Math.max(7.2, s.size - 1))
    const badgeWidth = Math.min(
      92,
      doc.getTextWidth(recommendationText) + 7,
    )
    box(LEFT, y + s.recommendationOffset, badgeWidth, s.recommendationHeight, C.green)
    text(
      recommendationText,
      LEFT + 3.2,
      y + s.recommendationOffset + 1.55,
      Math.max(7.2, s.size - 1),
      C.white,
      'bold',
    )
  }
  draw(s.details, LEFT, y + s.detailsOffset, C.muted)
  const photoX = photo ? LEFT + WIDTH - PHOTO_WIDTH : null
  const pitchX = photo
    ? photoX - VISUAL_GAP - PITCH_WIDTH
    : LEFT + WIDTH - PITCH_WIDTH
  drawPitch(pitchX, y, PITCH_WIDTH, PITCH_HEIGHT, r.position, r.pitchPosition)
  if (photo) {
    box(photoX, y, PHOTO_WIDTH, PHOTO_HEIGHT, C.green)
    containedImage(
      photo,
      photoX + 1.2,
      y + 1.2,
      PHOTO_WIDTH - 2.4,
      PHOTO_HEIGHT - 2.4,
    )
  }
  const linkY = y + s.linksOffset
  draw(s.profile, LEFT, y + s.profileOffset, C.green)
  linkButton('Perfil do atleta', r.profileUrl, LEFT, linkY, 40)
  linkButton('Vídeo', r.videoUrl, LEFT + 43, linkY, 33)
  y += s.identityHeight + gap

  box(LEFT, y, WIDTH, s.levelHeight, C.mint, C.line)
  s.levels.forEach(({ title, block }, i) => {
    const x = LEFT + s.pad + i * s.levelWidth
    text(title, x, y + s.pad, 7.1, C.muted, 'bold')
    draw(block, x, y + s.pad + 5, C.forest)
    if (i) {
      doc.setDrawColor(...C.line)
      doc.line(
        x - 3,
        y + s.pad,
        x - 3,
        y + s.levelHeight - s.pad - s.levelNote.height - 2,
      )
    }
  })
  draw(
    s.levelNote,
    LEFT + s.pad,
    y + s.levelHeight - s.pad - s.levelNote.height,
    C.muted,
  )
  y += s.levelHeight + gap

  label('COMO JOGA', LEFT, y)
  draw(s.description, LEFT, y + s.heading)
  y += s.heading + s.description.height + gap

  const drawList = (title, blocks, x, width, fill, color) => {
    box(x, y, width, s.traitsHeight, fill)
    label(title, x + s.pad, y + s.pad, color)
    let at = y + s.pad + s.heading
    blocks.forEach((block, i) => {
      text(
        String(i + 1).padStart(2, '0'),
        x + s.pad,
        at + 0.1,
        7,
        color,
        'bold',
      )
      drawLabeled(block, x + s.pad + 6, at)
      at += block.height + 2.2
    })
  }
  drawList(
    'QUALIDADES DETERMINANTES',
    s.strengths,
    LEFT,
    s.leftWidth,
    C.mint,
    C.green,
  )
  drawList(
    'PONTOS DE ATENÇÃO',
    s.attention,
    LEFT + s.leftWidth + s.gap,
    s.rightWidth,
    C.sand,
    [126, 102, 48],
  )
  y += s.traitsHeight + gap

  box(LEFT, y, WIDTH, s.fitHeight, C.paper, C.line)
  label('ENCAIXE NO ELENCO', LEFT + s.pad, y + s.pad)
  draw(s.fit, LEFT + s.pad, y + s.pad + s.heading)
  const comparisonX = s.fitStacked
    ? LEFT + s.pad
    : LEFT + s.fitWidth + s.gap + s.pad
  const comparisonY = s.fitStacked
    ? y + s.pad + s.heading + s.fit.height + s.gap
    : y + s.pad
  label('COMPARAÇÃO COM O ELENCO', comparisonX, comparisonY)
  draw(s.comparison, comparisonX, comparisonY + s.heading)
  y += s.fitHeight + gap

  box(LEFT, y, WIDTH, s.conclusionHeight, C.forest)
  label('CONCLUSÃO', LEFT + s.pad, y + s.pad, [203, 181, 122])
  draw(s.conclusion, LEFT + s.pad, y + s.pad + s.heading, C.white)
  y += s.conclusionHeight + gap
  text('RECORTE DA AVALIAÇÃO', LEFT, y, 7, C.muted, 'bold')
  draw(s.evidence, LEFT, y + 5, C.muted)

  if (r.dataPage) {
    doc.addPage()
    header('ANÁLISE DE DADOS')
    const metrics = (r.metrics || []).filter((m) => clean(m.label))
    function dataLayout(size) {
      const name = measure(
        r.name || 'Atleta',
        WIDTH,
        Math.min(19, size * 2),
        'bold',
      )
      const reference = measure(
        `Comparativo com ${r.reference || 'referência não informada'}`,
        WIDTH,
        size,
      )
      const context = measure(
        [
          `Recorte: ${present(r.dataPeriod)}`,
          `Fonte: ${present(r.dataSource)}`,
          `Atleta: ${present(r.athleteSample)}`,
          `Referência: ${present(r.referenceSample)}`,
        ].join('\n'),
        WIDTH - 8,
        size - 1,
      )
      const rows = metrics.map((m) => ({
        metric: m,
        block: measure(m.label, WIDTH - 42, size - 0.3, 'bold'),
      }))
      const reading = measure(present(r.dataReading), WIDTH - 8, size)
      const note = measure(
        'Atleta em verde; referência em cinza. Cada par usa a mesma escala, indicada pelos valores. Percentuais usam escala de 0 a 100. As outras escalas variam entre indicadores. Valores ausentes não são tratados como zero.',
        WIDTH,
        7.1,
      )
      const rowsHeight = rows.length
        ? rows.reduce((h, v) => h + v.block.height + 13, 0)
        : 12
      const height =
        name.height +
        reference.height +
        context.height +
        rowsHeight +
        reading.height +
        note.height +
        49
      return { name, reference, context, rows, reading, note, size, height }
    }
    const d = fitLayout(dataLayout)
    y = CONTENT_TOP
    draw(d.name, LEFT, y, C.forest)
    y += d.name.height + 2
    draw(d.reference, LEFT, y, C.muted)
    y += d.reference.height + 5
    box(LEFT, y, WIDTH, d.context.height + 8, C.mint)
    draw(d.context, LEFT + 4, y + 4)
    y += d.context.height + 14
    label('COMPARATIVO ESSENCIAL', LEFT, y)
    text('ATLETA', 151, y, 7, C.green, 'bold')
    text('REFERÊNCIA', 196, y, 7, C.muted, 'bold', { align: 'right' })
    y += 8
    for (const { metric: m, block } of d.rows) {
      draw(block, LEFT, y)
      if (m.lowerBetter)
        text('Menor é melhor', 196, y, 7, C.muted, 'normal', {
          align: 'right',
        })
      y += block.height + 2
      const a = numberValue(m.value),
        b = numberValue(m.referenceValue)
      const maximum = m.unit === '%' ? 100 : Math.max(a || 0, b || 0, 1)
      for (const [value, color, raw] of [
        [a, C.green, m.value],
        [b, [154, 175, 162], m.referenceValue],
      ]) {
        doc.setFillColor(...C.mint)
        doc.rect(LEFT, y, 145, 2.6, 'F')
        if (value != null && Number.isFinite(value)) {
          doc.setFillColor(...color)
          doc.rect(
            LEFT,
            y,
            Math.min(1, Math.max(0, value) / maximum) * 145,
            2.6,
            'F',
          )
        }
        text(
          `${fmtNumber(raw)}${m.unit === '%' ? '%' : m.unit ? ` ${m.unit}` : ''}`,
          196,
          y - 0.2,
          7.8,
          color === C.green ? C.green : C.muted,
          'bold',
          { align: 'right' },
        )
        y += 4
      }
      y += 3
    }
    if (!d.rows.length) {
      text('Nenhum indicador incluído nesta versão.', LEFT, y, 9, C.muted)
      y += 12
    }
    box(LEFT, y, WIDTH, d.reading.height + 14, C.forest)
    label('LEITURA DOS DADOS', LEFT + 4, y + 4, [203, 181, 122])
    draw(d.reading, LEFT + 4, y + 10, C.white)
    y += d.reading.height + 19
    draw(d.note, LEFT, y, C.muted)
  }

  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    rule(LEFT, 283, WIDTH, C.green)
    const signature = measure(
      `${r.author || `Scouting ${clubShort}`}  |  ${clubShort}`,
      150,
      7.2,
    )
    draw(signature, LEFT, 285.5, C.muted)
    text(
      `${p === 1 ? 'AVALIAÇÃO' : 'DADOS'}   ${p} / ${pages}`,
      196,
      285.5,
      7.2,
      C.green,
      'bold',
      { align: 'right' },
    )
  }
  return doc
}
const safeFilenamePart = (value, fallback) =>
  String(value || fallback)
    .replace(/[<>:\"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()

export const reportFilename = (r) => {
  const name = safeFilenamePart(r.name, 'ATLETA').toLocaleUpperCase('pt-BR')
  const position = safeFilenamePart(r.position, 'POSIÇÃO').toLocaleUpperCase('pt-BR')
  const club = safeFilenamePart(r.club, 'CLUBE').toLocaleUpperCase('pt-BR')
  return `RELATÓRIO ${name} - ${position} - ${club}.pdf`
}
