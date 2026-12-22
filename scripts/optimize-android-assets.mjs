import fs from 'fs'
import path from 'path'
import sharp from 'sharp'

const ANDROID_PUBLIC = path.resolve(process.argv[2] || 'android/app/src/main/assets/public')

if (!fs.existsSync(ANDROID_PUBLIC)) {
  console.error('No existe:', ANDROID_PUBLIC)
  process.exit(1)
}

function walk(dir) {
  let out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

function folderBytes(dir) {
  return walk(dir).reduce((s, f) => s + fs.statSync(f).size, 0)
}

const beforeBytes = folderBytes(ANDROID_PUBLIC)
console.log(`Tamaño inicial de android/assets/public: ${(beforeBytes / 1048576).toFixed(2)} MB`)

// 1. Eliminar de Android assets archivos ya servidos por HTTPS desde Vercel o completamente sin uso
const allFiles = walk(ANDROID_PUBLIC)
let removedCount = 0
let removedBytes = 0

const shouldRemove = (relPosix) => {
  const lower = relPosix.toLowerCase()
  // Videos y audio largo que la app ya reproduce desde https://listopatron.vercel.app/...
  if (lower.endsWith('.mp4')) return true
  if (lower === 'audio/intro_app2.mp3') return true
  if (lower === 'audio/notification.mp3') return true
  // Archivos legacy sin ninguna referencia en src/
  if (/^assets\/py_\d+\.jpe?g$/i.test(relPosix)) return true
  if (lower.startsWith('assets/whatsapp image')) return true
  if (lower === 'assets/partner/partner_woman.png' || lower === 'assets/partner/partner_woman.jpg') return true
  if (lower === 'assets/white_delivery_scooter.png') return true
  if (lower === 'listo_patron_hero.png') return true
  if (lower === 'logo mamey.png' || lower === 'logo blanco.png') return true
  if (lower === 'privacidad.html') return true
  if (lower === 'icons/mascotas.png') return true
  return false
}

for (const file of allFiles) {
  const rel = path.relative(ANDROID_PUBLIC, file).replace(/\\/g, '/')
  if (shouldRemove(rel)) {
    removedBytes += fs.statSync(file).size
    fs.unlinkSync(file)
    removedCount++
  }
}

console.log(`Removidos ${removedCount} archivos remotos/sin uso: -${(removedBytes / 1048576).toFixed(2)} MB`)

// 2. Comprimir imágenes PNG/JPG pesadas con sharp manteniendo nombres exactos y nitidez móvil
const remainingFiles = walk(ANDROID_PUBLIC)
let compressedCount = 0
let savedImgBytes = 0

for (const file of remainingFiles) {
  const rel = path.relative(ANDROID_PUBLIC, file).replace(/\\/g, '/')
  const ext = path.extname(file).toLowerCase()
  const origSize = fs.statSync(file).size

  if (!['.png', '.jpg', '.jpeg'].includes(ext)) continue
  if (ext === '.png' && origSize < 35000) continue
  if ((ext === '.jpg' || ext === '.jpeg') && origSize < 55000) continue

  try {
    const isEmojiOrIcon =
      rel.startsWith('emoji/') ||
      rel.startsWith('icons/') ||
      /assets\/(recomendar|compartir|opiniones|logo_marcador)/i.test(rel)
    const maxDim = isEmojiOrIcon ? 256 : 1024

    const inputBuf = fs.readFileSync(file)
    const meta = await sharp(inputBuf).metadata()
    let pipeline = sharp(inputBuf)

    if ((meta.width && meta.width > maxDim) || (meta.height && meta.height > maxDim)) {
      pipeline = pipeline.resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
    }

    let outBuf
    if (ext === '.png') {
      outBuf = await pipeline
        .png({ compressionLevel: 9, palette: true, quality: 78, effort: 8 })
        .toBuffer()
    } else {
      outBuf = await pipeline
        .jpeg({ quality: 76, mozjpeg: true })
        .toBuffer()
    }

    if (outBuf.length < origSize) {
      fs.writeFileSync(file, outBuf)
      savedImgBytes += origSize - outBuf.length
      compressedCount++
    }
  } catch (err) {
    console.warn(`Saltando ${rel}:`, err?.message || err)
  }
}

const afterBytes = folderBytes(ANDROID_PUBLIC)
console.log(`Optimizadas ${compressedCount} imágenes: -${(savedImgBytes / 1048576).toFixed(2)} MB`)
console.log(`Tamaño final de android/assets/public: ${(afterBytes / 1048576).toFixed(2)} MB`)
