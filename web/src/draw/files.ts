// The picture as a file: a small one for the gallery, a big one to save or share.
import { type Drawing, drawingToPng } from 'strata-react'

export async function thumbnail(drawing: Drawing): Promise<string> {
  const blob = await drawingToPng(drawing, { maxSide: 320 })
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('The small picture could not be made.'))
    reader.readAsDataURL(blob)
  })
}

/** The share sheet where there is one (an iPhone offers "Save Image" there), else a download. */
export async function saveImage(drawing: Drawing): Promise<void> {
  const blob = await drawingToPng(drawing)
  const file = new File([blob], 'my-picture.png', { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
    } catch (e) {
      // Closing the share sheet is not a failure.
      if (!(e instanceof DOMException && e.name === 'AbortError')) throw e
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
