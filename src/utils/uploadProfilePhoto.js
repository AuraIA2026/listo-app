import { ref, uploadString, getDownloadURL } from 'firebase/storage'
import { storage } from '../firebase'

/**
 * Compresses an image File into a 400px max JPEG data URL.
 */
export const compressAvatarDataUrl = (file, maxDim = 400, quality = 0.78) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        let { width, height } = img
        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width)
            width = maxDim
          }
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height)
          height = maxDim
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d').drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.onerror = reject
      img.src = e.target.result
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

/**
 * Uploads a compressed avatar data URL (or File) to Firebase Storage
 * under users/{uid}/avatar_{ts}.jpg and returns the public HTTPS URL.
 * Falls back to the data URL if Storage upload fails.
 */
export async function uploadProfilePhoto(uid, fileOrDataUrl) {
  const dataUrl =
    typeof fileOrDataUrl === 'string'
      ? fileOrDataUrl
      : await compressAvatarDataUrl(fileOrDataUrl)

  if (!uid || !dataUrl || !dataUrl.startsWith('data:')) {
    return dataUrl
  }

  try {
    const photoRef = ref(storage, `users/${uid}/avatar_${Date.now()}.jpg`)
    await uploadString(photoRef, dataUrl, 'data_url')
    return await getDownloadURL(photoRef)
  } catch (err) {
    console.warn('No se pudo subir foto a Storage, usando fallback comprimido:', err)
    return dataUrl
  }
}
