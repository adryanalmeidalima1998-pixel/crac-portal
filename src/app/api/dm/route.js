import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'


async function GET_() {
  try {
    const cases = await sql`SELECT * FROM dm_cases ORDER BY status ASC, criado_em DESC`
    const logs  = await sql`SELECT * FROM dm_logs  ORDER BY data DESC, criado_em DESC`
    return NextResponse.json({ cases: cases.rows, logs: logs.rows })
  } catch (err) {
    return NextResponse.json({ logs: [], error: erroInterno(err) }, { status: 500 })
  }
}

async function POST_(request) {
  try {
    const body = await request.json()
    const { type = 'case', ...data } = body

    if (type === 'log') {
      const result = await sql`
        INSERT INTO dm_logs (
          data, jogador, posicao, pe_dominante, categoria,
          periodo, local_queixa, membro_afetado, hd, tipo_trabalho, pre_pos, observacoes
        )
        VALUES (
          ${data.data || null},
          ${data.jogador || null},
          ${data.posicao || null},
          ${data.pe_dominante || null},
          ${data.categoria || 'Profissional'},
          ${data.periodo || null},
          ${data.local_queixa || null},
          ${data.membro_afetado || null},
          ${data.hd || null},
          ${data.tipo_trabalho || null},
          ${data.pre_pos || null},
          ${data.observacoes || null}
        )
        RETURNING *
      `
      return NextResponse.json({ log: result.rows[0] })
    }

    if (!data.jogador?.trim()) {
      return NextResponse.json({ error: 'Nome do jogador é obrigatório.' }, { status: 400 })
    }
    const result = await sql`
      INSERT INTO dm_cases (
        jogador, parte_corporal, tipo_lesao, diagnostico, hd_texto,
        estagio, status, membro, sintomatico, conduta,
        data_entrada, data_lesao, data_exame, data_cirurgia, previsao_retorno, observacoes
      )
      VALUES (
        ${data.jogador.trim()},
        ${data.parte_corporal || null},
        ${data.tipo_lesao || null},
        ${data.diagnostico || null},
        ${data.hd_texto || null},
        ${data.estagio || null},
        ${data.status || 'Tratamento'},
        ${data.membro || null},
        ${data.sintomatico !== undefined ? data.sintomatico : true},
        ${data.conduta || null},
        ${data.data_entrada || null},
        ${data.data_lesao || null},
        ${data.data_exame || null},
        ${data.data_cirurgia || null},
        ${data.previsao_retorno || null},
        ${data.observacoes || null}
      )
      RETURNING *
    `
    return NextResponse.json({ case: result.rows[0] })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'dm')
export const POST = rotaSaude(POST_, 'dm')
