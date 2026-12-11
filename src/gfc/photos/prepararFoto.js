import { LIMITE_FOTO_BYTES, TIPOS_FOTO } from '@/lib/futebol/fotos'

const TIPOS_POR_EXTENSAO = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const LADO_MAXIMO = 2048

async function otimizar(file) {
  const url = URL.createObjectURL(file)
  const canvas = document.createElement('canvas')
  try {
    const imagem = new Image()
    imagem.src = url
    await imagem.decode()
    const { naturalWidth: largura, naturalHeight: altura } = imagem
    if (!largura || !altura) throw new Error('Dimensões inválidas.')

    const contexto = canvas.getContext('2d')
    if (!contexto) throw new Error('Canvas indisponível.')
    let escala = Math.min(1, LADO_MAXIMO / Math.max(largura, altura))
    for (let tentativa = 0; tentativa < 6; tentativa++) {
      canvas.width = Math.max(1, Math.round(largura * escala))
      canvas.height = Math.max(1, Math.round(altura * escala))
      contexto.imageSmoothingQuality = 'high'
      contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height)
      // Navegadores sem codificador WebP devolvem PNG, que também conserva o fundo transparente.
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9))
      if (blob?.size && blob.size <= LIMITE_FOTO_BYTES) return blob
      escala *= 0.75
    }
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}

export async function prepararFoto(file) {
  const extensao = file.name.split('.').pop().toLowerCase()
  const tipo = file.type || TIPOS_POR_EXTENSAO[extensao]
  if (!TIPOS_FOTO.includes(tipo)) throw new Error('Envie a foto em JPG, PNG ou WEBP.')
  if (!file.size) throw new Error('O arquivo está vazio.')

  const imagem = file.type ? file : file.slice(0, file.size, tipo)
  if (imagem.size <= LIMITE_FOTO_BYTES) return imagem

  const otimizada = await otimizar(imagem).catch(() => {
    throw new Error('O navegador não conseguiu abrir ou preparar esta imagem.')
  })
  if (!otimizada) throw new Error('A foto ainda está grande após a otimização. Escolha uma imagem menor.')
  return otimizada
}
