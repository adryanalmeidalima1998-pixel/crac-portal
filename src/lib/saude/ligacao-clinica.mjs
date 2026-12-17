// Ligação com o clínico: ficha da fisio (restrições), dor durante teste e
// montagem dos relatos que alimentam o mapa de dor. Regras puras, sem banco.
import { norm, trechos } from './mapa-dor.mjs'

export class ErroClinico extends Error { constructor(msg, status = 400) { super(msg); this.status = status } }

export const TESTES = ['CMJ', 'Squat Jump', 'Drop Jump', 'Sprint', 'Agilidade (T-Test / COD)', 'Yo-Yo / teste aeróbio', 'Força (dinamometria)', 'Nórdico', 'Isocinético', 'Antropometria', 'Outro']
export const RESTRICOES = ['Sem treino com bola', 'Sem contato', 'Sem sprint / alta velocidade', 'Sem salto', 'Sem chute', 'Sem academia de membros inferiores', 'Sem academia de membros superiores', 'Treino separado / individual', 'Volume reduzido', 'Outra']

const ISO = /^\d{4}-\d{2}-\d{2}$/
const texto = (v, max) => { const s = String(v ?? '').trim(); return s ? s.slice(0, max) : null }
const dataOk = (v, rotulo, opcional = false) => {
  const s = String(v ?? '').slice(0, 10)
  if (!s) { if (opcional) return null; throw new ErroClinico(`Informe ${rotulo}.`) }
  if (!ISO.test(s) || Number.isNaN(Date.parse(s + 'T12:00:00Z'))) throw new ErroClinico(`Confira ${rotulo}.`)
  return s
}

export function validarRestricao(b = {}) {
  const atleta = texto(b.atleta, 255)
  if (!atleta) throw new ErroClinico('Escolha o atleta.')
  const restricao = texto(b.restricao, 120)
  if (!restricao) throw new ErroClinico('Informe a restrição.')
  const inicio = dataOk(b.inicio, 'o início')
  const fim = dataOk(b.fim, 'o fim', true)
  if (fim && fim < inicio) throw new ErroClinico('O fim não pode ser antes do início.')
  return { atleta, atleta_id: Number(b.atleta_id) > 0 ? Number(b.atleta_id) : null, restricao, regiao: texto(b.regiao, 120), inicio, fim, observacao: texto(b.observacao, 1000) }
}

export function validarOcorrencia(b = {}) {
  const atleta = texto(b.atleta, 255)
  if (!atleta) throw new ErroClinico('Escolha o atleta.')
  const teste = texto(b.teste, 80)
  if (!teste) throw new ErroClinico('Informe o teste ou a avaliação.')
  const data = dataOk(b.data, 'a data do teste')
  const regiao = texto(b.regiao, 120)
  if (!regiao) throw new ErroClinico('Informe onde foi a dor.')
  let intensidade = null
  if (b.intensidade !== undefined && b.intensidade !== null && String(b.intensidade).trim() !== '') {
    intensidade = Number(String(b.intensidade).replace(',', '.'))
    if (!Number.isFinite(intensidade) || intensidade < 0 || intensidade > 10) throw new ErroClinico('Intensidade da dor entre 0 e 10.')
  }
  return { atleta, atleta_id: Number(b.atleta_id) > 0 ? Number(b.atleta_id) : null, teste, data, interrompeu: b.interrompeu === true || b.interrompeu === 'true' || b.interrompeu === 'on', regiao, intensidade, observacao: texto(b.observacao, 1000) }
}

export const restricaoAtiva = (r, hoje) => !r.encerrada_em && String(r.inicio).slice(0, 10) <= hoje && (!r.fim || String(r.fim).slice(0, 10) >= hoje)
export const ocorrenciaPendente = o => !o.liberado_em

const dia = iso => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—'

// Alertas para o atleta (ou para o elenco quando atleta é omitido).
export function alertasClinicos({ ocorrencias = [], restricoes = [], hoje, atleta } = {}) {
  const de = a => !atleta || norm(a) === norm(atleta)
  const out = []
  for (const o of ocorrencias) if (de(o.atleta) && ocorrenciaPendente(o)) {
    out.push({ tipo: 'teste', nivel: 'risco', atleta: o.atleta, id: o.id, texto: `Dor durante ${o.teste} em ${dia(o.data)} (${o.regiao})${o.interrompeu ? ', teste interrompido' : ''}.`, acao: 'Confirmar a liberação clínica antes de treino intenso.' })
  }
  for (const r of restricoes) if (de(r.atleta) && restricaoAtiva(r, hoje)) {
    out.push({ tipo: 'restricao', nivel: 'atencao', atleta: r.atleta, id: r.id, texto: `${r.restricao}${r.regiao ? ` (${r.regiao})` : ''}${r.fim ? ` até ${dia(r.fim)}` : ', sem data de término'}.`, acao: 'Respeitar a restrição no planejamento da sessão.' })
  }
  return out
}

// Junta as fontes num formato único para o mapa de dor.
// questionario: [{atleta, data, texto, intensidade}]
// logs do DM: {jogador, data, local_queixa, membro_afetado}
// casos do DM: {jogador, data_lesao|data_entrada, parte_corporal, membro|membro_afetado}
// ocorrências: {atleta, data, regiao, intensidade}
export function relatosDoAtleta(atleta, { questionario = [], dmLogs = [], dmCasos = [], ocorrencias = [] } = {}) {
  const alvo = norm(atleta)
  const de = n => !atleta || norm(n) === alvo
  const out = []
  for (const q of questionario) if (de(q.atleta) && trechos(q.texto).length) out.push({ data: q.data, texto: q.texto, intensidade: q.intensidade ?? null, origem: 'questionario' })
  for (const l of dmLogs) if (de(l.jogador) && l.local_queixa) out.push({ data: l.data, texto: l.local_queixa, membro: l.membro_afetado, origem: 'dm' })
  for (const c of dmCasos) if (de(c.jogador) && c.parte_corporal) out.push({ data: c.data_lesao || c.data_entrada, texto: c.parte_corporal, membro: c.membro || c.membro_afetado, origem: 'dm' })
  for (const o of ocorrencias) if (de(o.atleta)) out.push({ data: o.data, texto: o.regiao, intensidade: o.intensidade, origem: 'teste' })
  return out
}

export const AVISO_PRIVACIDADE = 'Dor ou queixa não vai aqui: este campo é visível a toda a comissão. Registre no DM (Mapa de dor e ficha da fisio).'
