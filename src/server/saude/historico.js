// Histórico do Departamento Médico por temporada (mesma regra do sistema do Guarani).
// No portal do CRAC as temporadas ficam na mesma tabela, separadas pela coluna temporada.
import { sql } from './sql'
import { listarTemporadas, temporadaAtual } from '@/server/configuracao'

export async function temporadaValida(t) {
  const atual = await temporadaAtual()
  const v = String(t || atual)
  if (v !== String(atual) && !(await listarTemporadas()).some(temporada => String(temporada.ano) === v)) {
    throw new Error('Temporada inválida.')
  }
  return v
}

const dia = v => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null)
export function diasEntre(a, b) {
  if (!a || !b) return null
  const d = Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000) + 1
  return d > 0 ? d : null
}

// Normaliza o que vem do formulário
export function limparRegistro(b = {}) {
  const txt = (v, max = 2000) => (v == null || v === '' ? null : String(v).trim().slice(0, max) || null)
  const data = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null)
  const r = {
    jogador: txt(b.jogador, 255),
    diagnostico: txt(b.diagnostico, 500),
    parte_corporal: txt(b.parte_corporal, 100),
    tipo_lesao: txt(b.tipo_lesao, 100),
    membro: txt(b.membro, 20),
    gravidade: ['leve', 'moderada', 'grave'].includes(b.gravidade) ? b.gravidade : null,
    cirurgia: !!b.cirurgia,
    data_lesao: data(b.data_lesao),
    data_entrada: data(b.data_entrada),
    data_alta: data(b.data_alta),
    conduta: txt(b.conduta),
    observacoes: txt(b.observacoes),
    estagio_final: txt(b.estagio_final, 100),
  }
  const calc = diasEntre(r.data_lesao || r.data_entrada, r.data_alta)
  const manual = parseInt(b.dias_fora)
  r.dias_fora = Number.isFinite(manual) && manual > 0 ? manual : calc
  return r
}

export async function inserirRegistro(temporada, r, extra = {}, executor = sql) {
  const { rows } = await executor.query(
    `INSERT INTO dm_historico
      (temporada, jogador, diagnostico, parte_corporal, tipo_lesao, membro, gravidade, cirurgia,
       data_lesao, data_entrada, data_alta, dias_fora, conduta, observacoes, estagio_final,
       origem, caso_id, atendimentos, editado, atleta_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
    [temporada, r.jogador, r.diagnostico, r.parte_corporal, r.tipo_lesao, r.membro, r.gravidade, r.cirurgia,
      r.data_lesao, r.data_entrada, r.data_alta, r.dias_fora, r.conduta, r.observacoes, r.estagio_final,
      extra.origem || 'manual', extra.caso_id || null, extra.atendimentos || null, !!extra.editado, extra.atleta_id ?? null])
  return rows[0]
}

// Caso do DM que sai da lista (alta): vira registro do histórico
export function registroDoCaso(c, dataAlta) {
  const grave = /(\blca\b|cruzado|fratura|ruptura|menisc|grau\s*(iii|3))/i
  const moder = /(grau\s*(ii|2)\b|pubalgia|ligamentar|luxa)/i
  const hd = [c.diagnostico, c.hd_texto].filter(Boolean).join(' ')
  return limparRegistro({
    jogador: c.jogador,
    diagnostico: c.hd_texto || c.diagnostico,
    parte_corporal: c.parte_corporal,
    tipo_lesao: c.tipo_lesao,
    membro: c.membro,
    gravidade: grave.test(hd) ? 'grave' : moder.test(hd) ? 'moderada' : 'leve',
    cirurgia: !!c.data_cirurgia,
    data_lesao: dia(c.data_lesao),
    data_entrada: dia(c.data_entrada),
    data_alta: dataAlta,
    conduta: c.conduta,
    observacoes: c.observacoes,
    estagio_final: c.estagio,
  })
}
