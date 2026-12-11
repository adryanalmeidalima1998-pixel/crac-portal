import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { sql, rotaSaude, erroInterno } from '@/server/saude/sql'

// Fotos dos atletas guardadas no próprio banco (sem serviço externo de arquivos).
const TIPOS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const MAX = 1.5 * 1024 * 1024

async function GET_() {
  try {
    const { rows } = await sql`SELECT id, canonical_name, filename, updated_at FROM player_photos ORDER BY created_at DESC`
    return NextResponse.json({
      photos: rows.map(r => ({ id: r.id, canonical_name: r.canonical_name, filename: r.filename || '', url: `/api/fotos/${r.id}?v=${new Date(r.updated_at).getTime()}`, source: 'db' })),
    })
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
    if (!TIPOS[file.type]) return NextResponse.json({ error: 'Envie a foto em JPG, PNG ou WEBP.' }, { status: 400 })
    if (file.size > MAX) return NextResponse.json({ error: 'A foto pode ter no máximo 1,5 MB.' }, { status: 400 })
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
      return NextResponse.json({ photo: { ...foto, url: `/api/fotos/${foto.id}?v=${new Date(foto.updated_at).getTime()}` } })
    }
    const { rows } = await sql`
      INSERT INTO player_photos (canonical_name, filename, mime, dados)
      VALUES (${canonicalName}, ${filename}, ${file.type}, ${dados})
      ON CONFLICT (canonical_name) DO UPDATE
        SET filename = EXCLUDED.filename, mime = EXCLUDED.mime, dados = EXCLUDED.dados, updated_at = NOW()
      RETURNING id, canonical_name, filename, updated_at`
    const r = rows[0]
    return NextResponse.json({ photo: { ...r, url: `/api/fotos/${r.id}?v=${new Date(r.updated_at).getTime()}` } })
  } catch (err) {
    return NextResponse.json({ error: erroInterno(err) }, { status: 500 })
  }
}

export const GET = rotaSaude(GET_, 'fotos')
export const POST = rotaSaude(POST_, 'fotos')
