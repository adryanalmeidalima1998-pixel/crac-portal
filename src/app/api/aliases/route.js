import { NextResponse } from 'next/server'
import { rotaSaude } from '@/server/saude/sql'

// O portal do CRAC ainda não tem vínculo de nomes entre fontes (GPS, planilhas):
// as fotos casam pelo nome do atleta e por nomes parecidos.
async function GET_() {
  return NextResponse.json({ aliases: [] })
}
export const GET = rotaSaude(GET_, 'aliases')
