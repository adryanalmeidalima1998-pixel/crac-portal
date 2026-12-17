// @ts-nocheck -- mesmo teste do módulo JS compartilhado com os outros portais (asserções em JS puro).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {validarRestricao, validarOcorrencia, alertasClinicos, relatosDoAtleta, ErroClinico} from '../src/lib/saude/ligacao-clinica.mjs'
import {agregarDor} from '../src/lib/saude/mapa-dor.mjs'

test('validação da restrição e da ocorrência', () => {
  assert.throws(() => validarRestricao({atleta: 'A', restricao: 'Sem sprint', inicio: '2026-12-10', fim: '2026-12-01'}), ErroClinico)
  const o = validarOcorrencia({atleta: 'A', teste: 'Yo-Yo / teste aeróbio', data: '2026-12-16', regiao: 'Panturrilha direita', intensidade: '6', interrompeu: 'on'})
  assert.equal(o.interrompeu, true); assert.equal(o.intensidade, 6)
  assert.throws(() => validarOcorrencia({atleta: 'A', teste: 'CMJ', data: '2026-12-16'}), /onde foi a dor/)
})

test('dor em teste fica pendente até a liberação e restrição vale só no período', () => {
  const ocorrencias = [{id: 1, atleta: 'João', teste: 'Sprint', data: '2026-12-16', regiao: 'Posterior da coxa direita', liberado_em: null}, {id: 2, atleta: 'João', teste: 'CMJ', data: '2026-12-01', regiao: 'Joelho', liberado_em: '2026-12-02'}]
  const restricoes = [{id: 3, atleta: 'joao', restricao: 'Sem sprint', inicio: '2026-12-15', fim: '2026-12-20'}, {id: 4, atleta: 'João', restricao: 'Sem salto', inicio: '2026-11-01', fim: '2026-11-10'}]
  const a = alertasClinicos({ocorrencias, restricoes, hoje: '2026-12-17', atleta: 'JOÃO'})
  assert.deepEqual(a.map(x => x.id), [1, 3])
  assert.match(a[0].acao, /liberação clínica/)
})

test('relatos de questionário, DM e teste entram no mapa', () => {
  const rel = relatosDoAtleta('João', {
    questionario: [{atleta: 'Joao', data: '2026-12-15', texto: '9 - Panturrilha direita', intensidade: 4}, {atleta: 'Outro', data: '2026-12-15', texto: 'Lombar'}],
    dmLogs: [{jogador: 'João', data: '2026-12-14', local_queixa: 'Panturrilha', membro_afetado: 'MID'}],
    ocorrencias: [{atleta: 'João', data: '2026-12-16', regiao: 'Panturrilha direita', intensidade: 7}],
  })
  const ag = agregarDor(rel, {hoje: '2026-12-17'})
  assert.equal(ag.pontos.length, 1)
  assert.equal(ag.pontos[0].contagem, 3); assert.equal(ag.pontos[0].intensidade, 7)
  assert.deepEqual(ag.pontos[0].origens, {questionario: 1, dm: 1, teste: 1})
})
