// @ts-nocheck -- mesmo teste do módulo JS compartilhado com os outros portais (asserções em JS puro).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {regiaoDe, ladoDe, agregarDor, posicao, trechos} from '../src/lib/saude/mapa-dor.mjs'

test('códigos do formulário e rótulos por extenso', () => {
  assert.deepEqual(regiaoDe('7 - Posterior da coxa direita'), {zona: 'coxa_posterior', lado: 'D'})
  assert.deepEqual(regiaoDe('C'), {zona: 'joelho', lado: 'E'})
  assert.deepEqual(regiaoDe('Panturrilha esquerda'), {zona: 'panturrilha', lado: 'E'})
  assert.deepEqual(regiaoDe('Coxa Posterior / Isquiotibiais', 'MID'), {zona: 'coxa_posterior', lado: 'D'})
  assert.deepEqual(regiaoDe('Coluna Lombar', 'MIE'), {zona: 'lombar', lado: null})
  assert.deepEqual(regiaoDe('Distensão Bíceps Femoral'), {zona: 'coxa_posterior', lado: null})
  assert.deepEqual(regiaoDe('Joelho D'), {zona: 'joelho', lado: 'D'})
  assert.deepEqual(regiaoDe('Pé e tornozelo'), {zona: 'tornozelo', lado: null})
  assert.equal(regiaoDe('xpto'), null)
})

test('lado pelo membro afetado', () => {
  assert.equal(ladoDe('', 'MID e MIE'), 'B')
  assert.equal(ladoDe('', 'MSE'), 'E')
  assert.equal(ladoDe('adutor bilateral'), 'B')
})

test('agrega 60 dias, separa lados e guarda intensidade máxima', () => {
  const r = agregarDor([
    {data: '2026-12-16', texto: '7 - Posterior da coxa direita, 9 - Panturrilha direita', intensidade: 3},
    {data: '2026-12-10', texto: 'Posterior da coxa direita', intensidade: 6},
    {data: '2026-12-12', texto: 'Adutor', membro: 'Bilateral', origem: 'dm'},
    {data: '2026-09-01', texto: 'Joelho direito'},
    {data: '2026-12-11', texto: 'Algo estranho'},
  ], {hoje: '2026-12-17', dias: 60})
  const coxa = r.pontos.find(p => p.zona === 'coxa_posterior')
  assert.equal(coxa.contagem, 2); assert.equal(coxa.intensidade, 6); assert.equal(coxa.ultimo, '2026-12-16')
  assert.equal(r.pontos.filter(p => p.zona === 'adutor').length, 2)
  assert.ok(!r.pontos.some(p => p.zona === 'joelho'))
  assert.equal(r.naoMapeados.length, 1)
  assert.equal(r.relatos, 4)
})

test('posição respeita o lado do atleta', () => {
  assert.ok(posicao('coxa_anterior', 'D').x < 50)
  assert.ok(posicao('coxa_posterior', 'D').x > 50)
  assert.equal(trechos(['A', 'sem dor']).length, 1)
})
