// @ts-nocheck
// Trazido do CIG (Guarani) e adaptado à plataforma: marca do ambiente e APIs por cliente.
// Trim only empty white/transparent margins, preserving the whole photographed subject.
// The same preparation is used for new uploads and already-saved report photos.
export async function prepareReportPhoto(source) {
  if (
    !source ||
    typeof Image === 'undefined' ||
    typeof document === 'undefined'
  )
    return source
  const image = await new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Não foi possível abrir a foto.'))
    img.src = source
  })
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const scale = Math.min(1, 900 / Math.max(width, height))
  const probe = document.createElement('canvas')
  probe.width = Math.max(1, Math.round(width * scale))
  probe.height = Math.max(1, Math.round(height * scale))
  const ctx = probe.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Não foi possível preparar a foto.')
  ctx.drawImage(image, 0, 0, probe.width, probe.height)
  const pixels = ctx.getImageData(0, 0, probe.width, probe.height).data
  let left = probe.width,
    top = probe.height,
    right = -1,
    bottom = -1
  for (let y = 0; y < probe.height; y++) {
    for (let x = 0; x < probe.width; x++) {
      const i = (y * probe.width + x) * 4
      const empty =
        pixels[i + 3] < 20 ||
        (pixels[i] >= 244 && pixels[i + 1] >= 244 && pixels[i + 2] >= 244)
      if (empty) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  let crop = { x: 0, y: 0, width, height }
  if (right - left > 12 && bottom - top > 12) {
    const padding = Math.ceil(Math.max(right - left, bottom - top) * 0.045)
    const x = Math.max(0, left - padding)
    const y = Math.max(0, top - padding)
    const x2 = Math.min(probe.width, right + padding + 1)
    const y2 = Math.min(probe.height, bottom + padding + 1)
    crop = {
      x: (x * width) / probe.width,
      y: (y * height) / probe.height,
      width: ((x2 - x) * width) / probe.width,
      height: ((y2 - y) * height) / probe.height,
    }
  }
  const ratio = Math.min(1, 900 / Math.max(crop.width, crop.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(crop.width * ratio))
  canvas.height = Math.max(1, Math.round(crop.height * ratio))
  const output = canvas.getContext('2d')
  if (!output) throw new Error('Não foi possível preparar a foto.')
  output.fillStyle = '#1e293b'
  output.fillRect(0, 0, canvas.width, canvas.height)
  output.imageSmoothingEnabled = true
  output.imageSmoothingQuality = 'high'
  output.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  return canvas.toDataURL('image/jpeg', 0.95)
}
