const GREEN = [0, 102, 51]
const DARK = [20, 42, 32]
const MUTED = [90, 110, 101]
const LINE = [220, 231, 225]
const SOFT = [246, 249, 247]
const SOFT_GREEN = [239, 247, 242]

function cleanFileName(value) {
  return String(value || '')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

async function imageUrlToDataUrl(url) {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise(resolve => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch (_) {
    return null
  }
}

function dataImageType(dataUrl = '') {
  if (/^data:image\/png/i.test(dataUrl)) return 'PNG'
  if (/^data:image\/(webp|jpeg|jpg)/i.test(dataUrl)) return 'JPEG'
  return 'JPEG'
}

export async function exportComparisonPdf(report) {
  const mod = await import('jspdf')
  const jsPDF = mod.jsPDF ?? mod.default
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
    precision: 12,
  })

  const W = 210
  const H = 297
  const M = 13
  const CONTENT = W - M * 2
  const BOTTOM = H - 18
  let y = 13
  let page = 1

  const logo = await imageUrlToDataUrl('/brand/crac-escudo-256.png')

  const setText = (size = 9, style = 'normal', color = DARK) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.setTextColor(...color)
  }

  const getLines = (text, width, size = 8, style = 'normal') => {
    setText(size, style)
    return doc.splitTextToSize(String(text || '').trim(), width)
  }

  const footer = () => {
    doc.setDrawColor(...LINE)
    doc.line(M, H - 11, W - M, H - 11)
    setText(6.4, 'normal', MUTED)
    doc.text('CRAC · Portal de Gestão · Scouting', M, H - 6.5)
    doc.text(`COMPARAÇÃO ${page}`, W - M, H - 6.5, { align: 'right' })
  }

  const header = () => {
    if (logo) {
      try {
        doc.addImage(logo, dataImageType(logo), M, 9.5, 13, 13, undefined, 'MEDIUM')
      } catch (_) {}
    }
    setText(7.5, 'bold', GREEN)
    doc.text('CLUBE RECREATIVO E ATLÉTICO CATALANO', M + 17, 13.4)
    setText(6.4, 'normal', MUTED)
    doc.text('Centro de Inteligência - Scouting', M + 17, 17.2)
    setText(6.2, 'bold', GREEN)
    doc.text('COMPARAÇÃO DE ATLETAS', W - M, 13.4, { align: 'right' })
    setText(5.8, 'normal', MUTED)
    doc.text(new Date().toLocaleDateString('pt-BR'), W - M, 17.2, { align: 'right' })
    doc.setDrawColor(...LINE)
    doc.line(M, 26, W - M, 26)
    y = 31
  }

  const newPage = () => {
    footer()
    doc.addPage()
    page += 1
    header()
  }

  const need = height => {
    if (y + height > BOTTOM) newPage()
  }

  const section = title => {
    need(11)
    setText(7.2, 'bold', GREEN)
    doc.text(title.toUpperCase(), M, y)
    doc.setDrawColor(...LINE)
    doc.line(M, y + 2.4, W - M, y + 2.4)
    y += 7.5
  }

  const label = text => {
    setText(6.3, 'bold', GREEN)
    doc.text(String(text || '').toUpperCase(), M, y)
    y += 4.6
  }

  const paragraph = (text, maxWidth = CONTENT, opts = {}) => {
    const value = String(text || '').trim()
    if (!value) return
    const size = opts.size || 8
    const style = opts.bold ? 'bold' : 'normal'
    const lh = opts.lineHeight || 4.15
    const x = opts.x ?? M
    const lines = getLines(value, maxWidth, size, style)
    const height = lines.length * lh + (opts.after ?? 2.2)
    need(height)
    setText(size, style, opts.color || DARK)
    doc.text(lines, x, y, {
      lineHeightFactor: lh / (size * 0.3528),
      maxWidth,
    })
    y += height
  }

  const athleteCard = (athlete, x, labelText) => {
    const cardW = (CONTENT - 7) / 2
    const cardH = 34
    doc.setFillColor(...SOFT)
    doc.setDrawColor(...LINE)
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD')

    const photoSize = 23
    if (athlete?.photo) {
      try {
        doc.addImage(
          athlete.photo,
          dataImageType(athlete.photo),
          x + 4,
          y + 5.3,
          photoSize,
          photoSize,
          undefined,
          'MEDIUM',
        )
      } catch (_) {}
    } else {
      doc.setFillColor(231, 238, 234)
      doc.roundedRect(x + 4, y + 5.3, photoSize, photoSize, 2, 2, 'F')
      setText(5.7, 'bold', MUTED)
      doc.text('SEM FOTO', x + 15.5, y + 17.7, { align: 'center' })
    }

    const textX = x + 31
    const textW = cardW - 35
    setText(5.8, 'bold', GREEN)
    doc.text(labelText, textX, y + 6.6)

    const nameLines = getLines(athlete?.name || 'Atleta', textW, 10.8, 'bold').slice(0, 2)
    setText(10.8, 'bold', DARK)
    doc.text(nameLines, textX, y + 12.2, { lineHeightFactor: 1.05 })

    const details = [athlete?.position, athlete?.club].filter(Boolean).join(' - ') || 'Identificação não informada'
    const detailLines = getLines(details, textW, 6.7, 'normal').slice(0, 2)
    setText(6.7, 'normal', MUTED)
    doc.text(detailLines, textX, y + 20.3, { lineHeightFactor: 1.08 })

    const extra = [
      athlete?.age ? `${athlete.age} anos` : '',
      athlete?.foot && athlete.foot !== 'Não informado' ? athlete.foot : '',
      athlete?.profile,
    ].filter(Boolean).join(' | ')
    const extraLines = getLines(extra, textW, 6.5, 'normal').slice(0, 2)
    setText(6.5, 'normal', MUTED)
    doc.text(extraLines, textX, y + 27.2, { lineHeightFactor: 1.05 })
  }

  const twoColumnText = (leftTitle, leftText, rightTitle, rightText) => {
    const gap = 8
    const colW = (CONTENT - gap) / 2
    const bodySize = 7.7
    const lh = 4.05
    const leftLines = getLines(leftText || 'Não informado.', colW, bodySize, 'normal')
    const rightLines = getLines(rightText || 'Não informado.', colW, bodySize, 'normal')
    const h = 5.5 + Math.max(leftLines.length, rightLines.length) * lh + 3
    need(h)

    setText(6.2, 'bold', GREEN)
    doc.text(String(leftTitle).toUpperCase(), M, y)
    doc.text(String(rightTitle).toUpperCase(), M + colW + gap, y)

    setText(bodySize, 'normal', DARK)
    doc.text(leftLines, M, y + 5, {
      lineHeightFactor: lh / (bodySize * 0.3528),
      maxWidth: colW,
    })
    doc.text(rightLines, M + colW + gap, y + 5, {
      lineHeightFactor: lh / (bodySize * 0.3528),
      maxWidth: colW,
    })
    y += h
  }

  const drawDataSummary = (titleA, titleB) => {
    const gap = 7
    const cardW = (CONTENT - gap) / 2
    const cardH = 17
    const data = [
      {
        x: M,
        title: titleA,
        minutes: report.datasetA?.minutes ? `${Math.round(report.datasetA.minutes)} min` : 'Sem minutagem',
        games: report.datasetA?.games ? `${report.datasetA.games} jogos` : '',
      },
      {
        x: M + cardW + gap,
        title: titleB,
        minutes: report.datasetB?.minutes ? `${Math.round(report.datasetB.minutes)} min` : 'Sem minutagem',
        games: report.datasetB?.games ? `${report.datasetB.games} jogos` : '',
      },
    ]

    need(cardH + 3)
    data.forEach(item => {
      doc.setFillColor(...SOFT_GREEN)
      doc.setDrawColor(204, 224, 212)
      doc.roundedRect(item.x, y, cardW, cardH, 2.2, 2.2, 'FD')
      setText(6, 'bold', GREEN)
      doc.text(item.title, item.x + 4, y + 5)
      setText(10.5, 'bold', DARK)
      doc.text(item.minutes, item.x + 4, y + 10.5)
      if (item.games) {
        setText(6.2, 'normal', MUTED)
        doc.text(item.games, item.x + 4, y + 14.2)
      }
    })
    y += cardH + 4
  }

  const drawMetricsTable = metrics => {
    if (!metrics?.length) return
    const colA = 34
    const colB = CONTENT - 68
    const rowH = 7

    need(9)
    doc.setFillColor(...GREEN)
    doc.rect(M, y, CONTENT, 8, 'F')
    setText(6.2, 'bold', [255, 255, 255])
    doc.text(report.athleteA?.name || 'Atleta A', M + 3, y + 5.1)
    doc.text('MÉTRICA', W / 2, y + 5.1, { align: 'center' })
    doc.text(report.athleteB?.name || 'Atleta B', W - M - 3, y + 5.1, { align: 'right' })
    y += 8

    metrics.forEach((row, index) => {
      need(rowH)
      if (index % 2 === 0) {
        doc.setFillColor(...SOFT)
        doc.rect(M, y, CONTENT, rowH, 'F')
      }
      setText(7.5, 'bold', DARK)
      doc.text(String(row.a ?? '-'), M + 3, y + 4.7)
      doc.text(String(row.b ?? '-'), W - M - 3, y + 4.7, { align: 'right' })

      const metricLines = getLines(row.label || '', colB - 8, 6.5, 'normal')
      setText(6.5, 'normal', MUTED)
      doc.text(metricLines.slice(0, 1), W / 2, y + 4.6, { align: 'center' })
      y += rowH
    })
    y += 3
  }

  header()

  const titleA = report.athleteA?.name || 'Atleta A'
  const titleB = report.athleteB?.name || 'Atleta B'

  setText(15.5, 'bold', DARK)
  const titleLines = getLines(`${titleA} x ${titleB}`, CONTENT, 15.5, 'bold')
  doc.text(titleLines.slice(0, 2), M, y, { lineHeightFactor: 1.05 })
  y += titleLines.length > 1 ? 12 : 7

  const meta = `Função comparada: ${report.roleLabel || 'Não informada'}  |  Direcionamento: ${report.direction || 'Sem definição'}`
  paragraph(meta, CONTENT, { size: 7.3, color: MUTED, lineHeight: 3.8, after: 4 })

  need(38)
  athleteCard(report.athleteA || {}, M, 'ATLETA A')
  athleteCard(report.athleteB || {}, M + (CONTENT - 7) / 2 + 7, 'ATLETA B')
  y += 39

  section('Leitura comparativa')
  twoColumnText(
    `Como joga - ${titleA}`,
    report.athleteA?.reading,
    `Como joga - ${titleB}`,
    report.athleteB?.reading,
  )

  label('Comparação direta')
  paragraph(report.directComparison || 'Não informado.', CONTENT, { size: 7.9, lineHeight: 4.1, after: 3 })

  twoColumnText(
    `${titleA} oferece mais`,
    report.aAdds,
    `${titleB} oferece mais`,
    report.bAdds,
  )

  label('Encaixe / contexto de uso')
  paragraph(report.context || 'Não informado.', CONTENT, { size: 7.9, lineHeight: 4.1, after: 2 })

  // Os dados começam sempre em uma página limpa. Evita tabela quebrada e páginas com uma linha órfã.
  if (report.metrics?.length) {
    newPage()
    section('Comparação de dados locais')
    drawDataSummary(titleA, titleB)
    drawMetricsTable(report.metrics)
  }

  section('Conclusão')
  paragraph(report.conclusion || 'Não informado.', CONTENT, { size: 8.2, lineHeight: 4.3, after: 3 })

  if (report.conditions) {
    label('Pontos a validar')
    paragraph(report.conditions, CONTENT, { size: 7.8, lineHeight: 4.05, after: 3 })
  }

  need(15)
  doc.setFillColor(...SOFT_GREEN)
  doc.setDrawColor(190, 217, 201)
  doc.roundedRect(M, y, CONTENT, 13, 2.3, 2.3, 'FD')
  setText(6.2, 'bold', GREEN)
  doc.text('DIRECIONAMENTO INTERNO', M + 4, y + 4.7)
  setText(9, 'bold', DARK)
  doc.text(report.direction || 'Sem definição', M + 4, y + 9.4)
  y += 16

  footer()

  const filename = cleanFileName(
    `COMPARAÇÃO - ${titleA} x ${titleB} - CRAC`,
  ) || 'COMPARAÇÃO - CRAC'
  doc.save(`${filename}.pdf`)
}
