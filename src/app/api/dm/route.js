import { idsDm } from "@/server/saude/fisio"
import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'
import { NextResponse } from 'next/server'
import { usuarioAtual } from '@/server/auth'
import { transaction } from '@/server/db'
import { atletaPeloNome, registrarDisponibilidade } from '@/server/saude/disponibilidade'

// Etapa 10: cada registro aponta para o cadastro do atleta (squad.id), pelo id enviado ou pelo nome quando ele
// bate com um único atleta. A disponibilidade que a comissão vê é recalculada a cada gravação do caso.
const DISPONIBILIDADES = ['indisponivel', 'restrito', 'disponivel']
async function atletaDo(data) {
  const id = parseInt(data.atleta_id)
  if (id > 0) {
    const { rows } = await sql`SELECT id FROM squad WHERE id = ${id}`
    if (rows[0]) return id
  }
  return atletaPeloNome(null, data.jogador)
}


async function GET_() {
  try {
    const ids=await idsDm()
    const cases = await sql`SELECT * FROM dm_cases WHERE (${ids}::int[] IS NULL OR atleta_id=ANY(${ids}::int[])) ORDER BY status ASC, criado_em DESC`
    const logs  = await sql`SELECT * FROM dm_logs WHERE (${ids}::int[] IS NULL OR atleta_id=ANY(${ids}::int[])) ORDER BY data DESC, criado_em DESC`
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
      const atleta = await atletaDo(data)
    const ids=await idsDm(); if(ids&&!ids.includes(atleta))return new NextResponse(null,{status:403})
      const result = await sql`
        INSERT INTO dm_logs (
          atleta_id, data, jogador, posicao, pe_dominante, categoria,
          periodo, local_queixa, membro_afetado, hd, tipo_trabalho, pre_pos, observacoes
        )
        VALUES (
          ${atleta},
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
    const atleta = await atletaDo(data)
    const ids=await idsDm(); if(ids&&!ids.includes(atleta))return new NextResponse(null,{status:403})
    const disp = DISPONIBILIDADES.includes(data.disponibilidade) ? data.disponibilidade : null
    const result = await sql`
      INSERT INTO dm_cases (
        atleta_id, disponibilidade, jogador, parte_corporal, tipo_lesao, diagnostico, hd_texto,
        estagio, status, membro, sintomatico, conduta,
        data_entrada, data_lesao, data_exame, data_cirurgia, previsao_retorno, observacoes
      )
      VALUES (
        ${atleta}, ${disp},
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
    const u = await usuarioAtual()
    await transaction(c => registrarDisponibilidade(c, u?.id ?? null, atleta, 'caso'))
    return NextResponse.json({ case: result.rows[0] })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'dm')
export const POST = rotaSaude(POST_, 'dm')
