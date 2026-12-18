import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { inserirRegistro, registroDoCaso } from '@/server/saude/historico'
import { NextResponse } from 'next/server'
import { usuarioAtual } from '@/server/auth'
import { temporadaAtual } from '@/server/configuracao'
import { hojeBR } from '@/lib/periodo'
import { transaction } from '@/server/db'
import { atletaPeloNome, registrarDisponibilidade } from '@/server/saude/disponibilidade'

const DISPONIBILIDADES = ['indisponivel', 'restrito', 'disponivel']
async function atletaDo(data) {
  const id = parseInt(data.atleta_id)
  if (id > 0) {
    const { rows } = await sql`SELECT id FROM squad WHERE id = ${id}`
    if (rows[0]) return id
  }
  return atletaPeloNome(null, data.jogador)
}

import {permiteDm} from "@/server/saude/fisio"
async function PUT_(request, context) {
  try {
    const { id: rawId } = await context.params
    const id   = parseInt(rawId)
    const body = await request.json()
    const { type = 'case', ...data } = body

    if (type === 'log') {
      const atletaLog = await atletaDo(data)
    if(!await permiteDm(type,id,atletaLog??null))return new NextResponse(null,{status:403})
      const result = await sql`
        UPDATE dm_logs SET
          atleta_id      = ${atletaLog},
          data           = ${data.data || null},
          jogador        = ${data.jogador || null},
          posicao        = ${data.posicao || null},
          pe_dominante   = ${data.pe_dominante || null},
          categoria      = ${data.categoria || 'Profissional'},
          periodo        = ${data.periodo || null},
          local_queixa   = ${data.local_queixa || null},
          membro_afetado = ${data.membro_afetado || null},
          hd             = ${data.hd || null},
          tipo_trabalho  = ${data.tipo_trabalho || null},
          pre_pos        = ${data.pre_pos || null},
          observacoes    = ${data.observacoes || null}
        WHERE id = ${id}
        RETURNING *
      `
      return NextResponse.json({ log: result.rows[0] })
    }

    const atleta = await atletaDo(data)
    if(!await permiteDm(type,id,atleta??null))return new NextResponse(null,{status:403})
    const antes = (await sql`SELECT atleta_id FROM dm_cases WHERE id = ${id}`).rows[0]
    const result = await sql`
      UPDATE dm_cases SET
        atleta_id        = ${atleta},
        disponibilidade  = ${DISPONIBILIDADES.includes(data.disponibilidade) ? data.disponibilidade : null},
        jogador          = ${data.jogador?.trim()},
        parte_corporal   = ${data.parte_corporal || null},
        tipo_lesao       = ${data.tipo_lesao || null},
        diagnostico      = ${data.diagnostico || null},
        hd_texto         = ${data.hd_texto || null},
        estagio          = ${data.estagio || null},
        status           = ${data.status || 'Tratamento'},
        membro           = ${data.membro || null},
        sintomatico      = ${data.sintomatico !== undefined ? data.sintomatico : true},
        conduta          = ${data.conduta || null},
        data_entrada     = ${data.data_entrada || null},
        data_lesao       = ${data.data_lesao || null},
        data_exame       = ${data.data_exame || null},
        data_cirurgia    = ${data.data_cirurgia || null},
        previsao_retorno = ${data.previsao_retorno || null},
        observacoes      = ${data.observacoes || null},
        atualizado_em    = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    if (!result.rows.length) {
      return NextResponse.json({ error: 'Caso não encontrado.' }, { status: 404 })
    }
    const u = await usuarioAtual()
    await transaction(async c => {
      await registrarDisponibilidade(c, u?.id ?? null, atleta, 'caso')
      if (antes?.atleta_id && antes.atleta_id !== atleta) await registrarDisponibilidade(c, u?.id ?? null, antes.atleta_id, 'caso')
    })
    return NextResponse.json({ case: result.rows[0] })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

async function DELETE_(request, context) {
  try {
    // Next.js 15: params must be awaited
    const { id: rawId } = await context.params
    const id   = parseInt(rawId)
    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type') || 'case'
    if(!await permiteDm(type,id))return new NextResponse(null,{status:403})

    if (type === 'log') {
      await sql`DELETE FROM dm_logs WHERE id = ${id}`
    } else {
      const excluir = searchParams.get('modo') === 'excluir'
      const temporada = String(await temporadaAtual())
      const alta = searchParams.get('alta') || hojeBR().iso
      if (!excluir && !/^\d{4}-\d{2}-\d{2}$/.test(alta)) {
        return NextResponse.json({ error: 'Informe uma data de alta válida.' }, { status: 400 })
      }
      const u = await usuarioAtual()
      const resultado = await transaction(async c => {
        const { rows } = await c.query(
          `SELECT *, data_lesao::text AS data_lesao, data_entrada::text AS data_entrada
             FROM dm_cases WHERE id = $1 FOR UPDATE`, [id])
        const caso = rows[0]
        if (!caso) return { ok: true, registro: null }
        if (!excluir && (caso.data_lesao || caso.data_entrada) && alta < (caso.data_lesao || caso.data_entrada)) {
          return { error: 'A data da alta deve ser igual ou posterior ao início do caso.' }
        }
        const registro = excluir ? null : await inserirRegistro(temporada, registroDoCaso(caso, alta), {
          origem: 'caso', caso_id: id, atleta_id: caso.atleta_id,
        }, c)
        await c.query('DELETE FROM dm_cases WHERE id = $1', [id])
        await registrarDisponibilidade(c, u?.id ?? null, caso.atleta_id ?? null, excluir ? 'exclusao' : 'alta')
        return { ok: true, registro }
      })
      return NextResponse.json(resultado, resultado.error ? { status: 400 } : undefined)
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const PUT = rotaSaude(PUT_, 'dm')
export const DELETE = rotaSaude(DELETE_, 'dm')
