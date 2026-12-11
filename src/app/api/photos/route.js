import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { LIMITE_FOTO_BYTES, TIPOS_FOTO } from '@/lib/futebol/fotos'
import { fotoDaGaleria, listarFotos } from '@/server/saude/fotos'
import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'

// Fotos dos atletas guardadas no próprio banco (sem serviço externo de arquivos).
async function GET_() {
  try {
    return NextResponse.json({ photos: await listarFotos() })
  } catch (err) {
    return NextResponse.json({ photos: [], error: erroInterno(err) }, { status: 500 })
  }
}

async function POST_(request) {
  try {
    const formData = await request.formData()
    const file = formData.get('file')
    if (!file || typeof file === 'string') return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 })
    const filename = String(file.name || '').slice(0, 255)
    const galeria = formData.get('modo') === 'galeria'
    const canonicalName = (galeria ? filename.replace(/\.[^.]+$/, '') : String(formData.get('canonical_name') || '')).trim().slice(0, 255)
    if (!canonicalName) return NextResponse.json({ error: 'Nome do atleta é obrigatório.' }, { status: 400 })
    if (!TIPOS_FOTO.includes(file.type)) return NextResponse.json({ error: 'Envie a foto em JPG, PNG ou WEBP.' }, { status: 400 })
    if (!file.size) return NextResponse.json({ error: 'O arquivo está vazio.' }, { status: 400 })
    if (file.size > LIMITE_FOTO_BYTES) return NextResponse.json({ error: 'A foto excedeu o limite de envio do portal.' }, { status: 413 })
    const dados = Buffer.from(await file.arrayBuffer())
    if (galeria) {
      const primeiro = await sql`
        INSERT INTO player_photos (canonical_name, filename, mime, dados)
        VALUES (${canonicalName}, ${filename}, ${file.type}, ${dados})
        ON CONFLICT (canonical_name) DO NOTHING
        RETURNING id, canonical_name, filename, updated_at`
      let foto = primeiro.rows[0]
      if (!foto) {
        const igual = await sql`SELECT id, canonical_name, filename, updated_at FROM player_photos
          WHERE canonical_name = ${canonicalName} AND dados = ${dados} AND mime = ${file.type}`
        foto = igual.rows[0]
      }
      if (!foto) {
        const sufixo = createHash('sha256').update(dados).digest('hex').slice(0, 16)
        const { rows } = await sql`
          INSERT INTO player_photos (canonical_name, filename, mime, dados)
          VALUES (${canonicalName.slice(0, 230) + ' (' + sufixo + ')'}, ${filename}, ${file.type}, ${dados})
          ON CONFLICT (canonical_name) DO UPDATE SET canonical_name = EXCLUDED.canonical_name
          RETURNING id, canonical_name, filename, updated_at`
        foto = rows[0]
      }
      return NextResponse.json({ photo: fotoDaGaleria(foto) })
    }
    const { rows } = await sql`
      INSERT INTO player_photos (canonical_name, filename, mime, dados)
      VALUES (${canonicalName}, ${filename}, ${file.type}, ${dados})
      ON CONFLICT (canonical_name) DO UPDATE
        SET filename = EXCLUDED.filename, mime = EXCLUDED.mime, dados = EXCLUDED.dados, updated_at = NOW()
      RETURNING id, canonical_name, filename, updated_at`
    const r = rows[0]
    return NextResponse.json({ photo: fotoDaGaleria(r) })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'fotos')
export const POST = rotaSaude(POST_, 'fotos')
