// Mapa de dor: converte relatos de dor (questionário diário, queixas do DM,
// ocorrências em testes) em regiões do corpo com lado, contagem, intensidade
// máxima e data do último relato. Puro e sem dependências, para rodar no
// servidor, no navegador e nos testes.
//
// Coordenadas num sistema 100 × 200 por vista (frente e costas). O lado é o
// do atleta: na vista de frente, o lado direito do atleta fica à esquerda de
// quem olha.

export const ZONAS = [
  // chave, rótulo, vista, x do lado direito na vista (ou 50 se central), y, palavras-chave
  ['cabeca', 'Cabeça / face', 'front', 50, 12, ['cabeca', 'face', 'cranio', 'testa', 'nariz', 'mandibula']],
  ['cervical', 'Cervical', 'back', 50, 27, ['cervical', 'pescoco', 'cervicalgia', 'trapezio']],
  ['ombro', 'Ombro / deltoide', 'front', 28, 40, ['ombro', 'deltoide', 'clavicula', 'manguito']],
  ['peitoral', 'Peitoral', 'front', 40, 46, ['peitoral', 'peito', 'torax', 'costela', 'esterno']],
  ['dorso', 'Dorso', 'back', 39, 48, ['dorso', 'dorsal', 'escapula', 'toracica', 'costas']],
  ['biceps', 'Braço (bíceps)', 'front', 24, 58, ['biceps braquial', 'biceps', 'braco']],
  ['triceps', 'Braço (tríceps)', 'back', 24, 58, ['triceps']],
  ['cotovelo', 'Cotovelo', 'back', 21, 69, ['cotovelo', 'epicondil', 'olecrano']],
  ['punho', 'Antebraço / punho', 'front', 14, 90, ['punho', 'antebraco']],
  ['mao', 'Mão / dedos', 'front', 11, 99, ['mao', 'dedo', 'polegar']],
  ['abdome', 'Abdome', 'front', 50, 75, ['abdome', 'abdomen', 'abdominal', 'reto abdominal', 'obliquo']],
  ['lombar', 'Lombar', 'back', 50, 76, ['lombar', 'lombalgia', 'lombossacra', 'sacro', 'coluna']],
  ['quadril', 'Quadril / flexores', 'front', 38, 90, ['flexor', 'flexores do quadril', 'iliopsoas', 'psoas', 'quadril']],
  ['pubis', 'Púbis / virilha', 'front', 50, 99, ['pubis', 'pubalgia', 'virilha', 'inguinal']],
  ['gluteo', 'Glúteo', 'back', 40, 93, ['gluteo', 'piriforme']],
  ['adutor', 'Adutor', 'front', 45, 107, ['adutor', 'adutores', 'adutora']],
  ['coxa_anterior', 'Coxa anterior / quadríceps', 'front', 38, 118, ['anterior da coxa', 'coxa anterior', 'quadriceps', 'reto femoral', 'vasto']],
  ['coxa_posterior', 'Coxa posterior / isquiotibiais', 'back', 39, 116, ['posterior da coxa', 'coxa posterior', 'isquiotibia', 'isquio', 'biceps femoral', 'semimembranoso', 'semitendinoso', 'posteriores']],
  ['joelho', 'Joelho (anterior)', 'front', 39, 141, ['joelho anterior', 'patela', 'patelar', 'joelho', 'menisco', 'lca', 'lcm', 'lcl', 'lcp', 'ligamento cruzado', 'ligamento colateral']],
  ['joelho_posterior', 'Joelho (posterior)', 'back', 39, 141, ['joelho posterior', 'poplitea', 'poplite']],
  ['tibial', 'Canela / tibial anterior', 'front', 39, 165, ['tibial', 'canela', 'tibia', 'periostite']],
  ['panturrilha', 'Panturrilha', 'back', 39, 159, ['panturrilha', 'gastrocnemio', 'soleo', 'gemeo']],
  ['calcaneo', 'Tendão calcâneo', 'back', 40, 181, ['calcaneo', 'aquiles', 'aquileana', 'aquileu']],
  ['tornozelo', 'Tornozelo', 'front', 40, 185, ['tornozelo', 'maleolo', 'entorse de tornozelo']],
  ['pe', 'Pé', 'front', 40, 196, ['pe', 'plantar', 'fascia', 'metatarso', 'halux', 'calcanhar']],
].map(([key, label, view, x, y, words]) => ({key, label, view, x, y, central: x === 50, words}))

const ZONA = new Map(ZONAS.map(z => [z.key, z]))
export const zona = key => ZONA.get(key) || null

// Códigos numerados do formulário de bem-estar (mesmos do sistema do Ângelo).
const CODIGOS = {
  1: ['coxa_anterior', 'D'], 2: ['coxa_anterior', 'E'], 3: ['adutor', 'D'], 4: ['adutor', 'E'], 5: ['tibial', 'D'], 6: ['tibial', 'E'],
  7: ['coxa_posterior', 'D'], 8: ['coxa_posterior', 'E'], 9: ['panturrilha', 'D'], 10: ['panturrilha', 'E'], 11: ['gluteo', 'E'], 12: ['gluteo', 'D'],
  13: ['quadril', 'D'], 14: ['quadril', 'E'], 15: ['peitoral', 'D'], 16: ['peitoral', 'E'], 17: ['dorso', 'E'], 18: ['dorso', 'D'],
  19: ['biceps', 'D'], 20: ['biceps', 'E'], 21: ['triceps', 'E'], 22: ['triceps', 'D'],
  A: ['abdome', null], B: ['joelho', 'D'], C: ['joelho', 'E'], D: ['tornozelo', 'D'], E: ['tornozelo', 'E'], F: ['lombar', null],
  G: ['joelho_posterior', 'E'], H: ['joelho_posterior', 'D'], I: ['calcaneo', 'E'], J: ['calcaneo', 'D'], L: ['ombro', 'D'], M: ['ombro', 'E'],
  N: ['punho', 'D'], O: ['punho', 'E'], P: ['cervical', null], Q: ['cotovelo', 'E'], R: ['cotovelo', 'D'],
}

export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim()

// Lado a partir do texto ou do campo "membro afetado" (MID, MIE, MSD, MSE, Bilateral).
export function ladoDe(texto, membro) {
  const m = norm(membro).replace(/\s/g, '')
  if (m) {
    if (m.includes('bilateral') || (/(mid|msd)/.test(m) && /(mie|mse)/.test(m))) return 'B'
    if (/^(mid|msd)$/.test(m)) return 'D'
    if (/^(mie|mse)$/.test(m)) return 'E'
  }
  const t = ' ' + norm(texto) + ' '
  const d = /\bdireit|\b(dir|dto|dta)\b|\s(d|dir)\s*$/.test(t), e = /\besquerd|\b(esq)\b|\s(e|esq)\s*$/.test(t)
  if (/bilateral|ambos|ambas/.test(t) || (d && e)) return 'B'
  if (d) return 'D'
  if (e) return 'E'
  return null
}

// Encontra a zona de um trecho de texto. Retorna {zona, lado} ou null.
export function regiaoDe(texto, membro) {
  const raw = String(texto ?? '').trim()
  if (!raw) return null
  const code = raw.match(/^\s*(\d{1,2}|[a-r])\s*(?:[-–—:.)]|$)/i)
  if (code) {
    const c = CODIGOS[code[1].toUpperCase()] || CODIGOS[Number(code[1])]
    if (c) return {zona: c[0], lado: c[1]}
  }
  const t = ' ' + norm(raw) + ' '
  let best = null
  for (const z of ZONAS) for (const w of z.words) {
    const hit = w.length <= 3 ? new RegExp(`\\b${w}\\b`).test(t) : t.includes(w)
    if (hit && (!best || w.length > best.len)) best = {zona: z.key, len: w.length}
  }
  if (!best) return null
  return {zona: best.zona, lado: ZONA.get(best.zona).central ? null : ladoDe(raw, membro)}
}

// "1 - Anterior da coxa direita, 9 - Panturrilha direita" → trechos.
export function trechos(texto) {
  if (Array.isArray(texto)) return texto.flatMap(trechos)
  return String(texto ?? '').split(/[,;\n|]+/).map(s => s.trim()).filter(s => s && !/^(0|sem dor|nenhum[a]?|nao|não)$/i.test(s))
}

const DIA = 86400000
const isoDia = v => {
  if (!v) return null
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10)
  const s = String(v), br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null
}
const idade = (dia, hoje) => Math.round((Date.parse(hoje + 'T12:00:00Z') - Date.parse(dia + 'T12:00:00Z')) / DIA)

// relatos: [{data, texto, membro?, intensidade?, origem: 'questionario'|'dm'|'teste'}]
export function agregarDor(relatos, {hoje, dias = 60} = {}) {
  const pontos = new Map(), naoMapeados = new Map(), porDia = new Map()
  let total = 0
  for (const r of relatos) {
    const dia = isoDia(r.data)
    if (!dia) continue
    const a = idade(dia, hoje)
    if (a < 0 || a >= dias) continue
    total++
    porDia.set(dia, Math.max(porDia.get(dia) || 0, Number(r.intensidade) || 1))
    const vistos = new Set()
    for (const t of trechos(r.texto)) {
      const reg = regiaoDe(t, r.membro)
      const lados = !reg ? [null] : reg.lado === 'B' ? ['D', 'E'] : [reg.lado]
      for (const lado of lados) {
        const k = reg ? `${reg.zona}:${lado || '-'}` : '?' + norm(t)
        if (vistos.has(k)) continue
        vistos.add(k)
        const dest = reg ? pontos : naoMapeados
        const p = dest.get(k) || (reg ? {zona: reg.zona, lado, rotulo: rotuloDe(reg.zona, lado), contagem: 0, intensidade: null, ultimo: dia, origens: {}} : {rotulo: t, contagem: 0, ultimo: dia, origens: {}})
        p.contagem++
        if (Number.isFinite(Number(r.intensidade)) && Number(r.intensidade) > 0) p.intensidade = Math.max(p.intensidade || 0, Number(r.intensidade))
        if (dia > p.ultimo) p.ultimo = dia
        p.origens[r.origem || 'questionario'] = (p.origens[r.origem || 'questionario'] || 0) + 1
        dest.set(k, p)
      }
    }
  }
  const lista = [...pontos.values()].sort((a, b) => b.contagem - a.contagem || b.ultimo.localeCompare(a.ultimo))
  return {pontos: lista, naoMapeados: [...naoMapeados.values()], relatos: total, diasComDor: porDia.size, porDia: Object.fromEntries(porDia)}
}

export function rotuloDe(zonaKey, lado) {
  const z = ZONA.get(zonaKey)
  if (!z) return zonaKey
  return z.central || !lado ? z.label : `${z.label} ${lado === 'D' ? 'direito(a)' : 'esquerdo(a)'}`
}

// Posição do ponto no desenho: {view, x, y}.
export function posicao(zonaKey, lado) {
  const z = ZONA.get(zonaKey)
  if (!z) return null
  if (z.central) return {view: z.view, x: 50, y: z.y}
  const xDireito = z.view === 'front' ? z.x : 100 - z.x
  if (lado === 'E') return {view: z.view, x: 100 - xDireito, y: z.y}
  if (lado === 'D') return {view: z.view, x: xDireito, y: z.y}
  return {view: z.view, x: 50, y: z.y, semLado: true}
}

// Contorno do corpo (mesmo desenho vetorial dos relatórios de bem-estar), em SVG.
const CONTORNO = [
  [52, 22, 54, 22, 55, 21], [54, 26, 56, 29, 61, 30], [66, 32, 73, 32, 76, 37], [80, 42, 79, 47, 80, 51], [81, 56, 82, 62, 83, 66], [86, 72, 86, 81, 89, 88],
  [90, 90, 92, 94, 92, 97], [93, 103, 90, 107, 88, 106], [86, 105, 85, 101, 85, 98], [83, 102, 81, 100, 82, 97], [83, 94, 84, 91, 83, 89], [80, 82, 77, 76, 76, 70],
  [74, 65, 71, 58, 69, 53], [67, 61, 63, 70, 65, 79], [66, 84, 69, 89, 68, 96], [69, 104, 67, 116, 65, 124], [63, 131, 64, 137, 64, 142], [64, 148, 67, 154, 65, 163],
  [63, 173, 61, 180, 62, 185], [62, 189, 65, 192, 66, 195], [64, 198, 58, 197, 56, 196], [54, 194, 55, 189, 54, 185], [54, 178, 53, 171, 53, 166], [52, 158, 54, 150, 55, 143],
  [55, 136, 52, 129, 52, 121], [51, 114, 51, 106, 50, 102],
]
function contornoPath() {
  const half = [[50, 22], ...CONTORNO], full = [...half]
  for (let i = half.length - 1; i > 0; i--) { const p = half[i], prev = half[i - 1]; full.push([100 - p[2], p[3], 100 - p[0], p[1], 100 - prev.at(-2), prev.at(-1)]) }
  return `M${full[0][0]} ${full[0][1]} ` + full.slice(1).map(c => `C${c.join(' ')}`).join(' ') + ' Z'
}
export const CORPO_PATH = contornoPath()
export const CABECA_PATH = 'M50 3 C58 3 60 7 59 14 C59 19 56 23 53 25 C51 26 49 26 47 25 C44 23 41 19 41 14 C40 7 42 3 50 3 Z'

// Cor por intensidade (0–10) ou, sem intensidade, por frequência.
export function corDoPonto(p) {
  const n = p.intensidade ?? (p.contagem >= 5 ? 8 : p.contagem >= 3 ? 6 : 4)
  return n >= 7 ? '#dc2626' : n >= 4 ? '#f59e0b' : '#facc15'
}
