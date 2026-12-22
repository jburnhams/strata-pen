// Saving a picture from the drawing screen: the share sheet where the device has one, else a download.
import { emptyDrawing } from 'strata-react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { saveImage, thumbnail } from '../../src/draw/files'
import { layOut } from '../utils/pen'

const drawing = emptyDrawing(100, 100)

beforeEach(() => {
  layOut()
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['png'], { type: 'image/png' })))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  // jsdom has neither, so what a test adds is taken away again.
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

/** jsdom has no share sheet: a navigator that has one, answering as given. */
function withShare(share: () => Promise<void>) {
  const spy = vi.fn(share)
  vi.stubGlobal('navigator', { canShare: () => true, share: spy })
  return spy
}

describe('saving a picture', () => {
  it('downloads a PNG where there is no share sheet', async () => {
    vi.useFakeTimers()
    URL.createObjectURL = vi.fn(() => 'blob:picture')
    const revoke = vi.fn()
    URL.revokeObjectURL = revoke
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await saveImage(drawing)
    expect(click).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(1000)
    expect(revoke).toHaveBeenCalledWith('blob:picture')
  })

  it('offers the share sheet, and closing it is not a failure', async () => {
    const share = withShare(() => Promise.reject(new DOMException('closed', 'AbortError')))
    await expect(saveImage(drawing)).resolves.toBeUndefined()
    expect(share).toHaveBeenCalledOnce()
  })

  it('reports a share that failed', async () => {
    withShare(() => Promise.reject(new Error('no room')))
    await expect(saveImage(drawing)).rejects.toThrow('no room')
  })

  it('says when the small picture cannot be read', async () => {
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>)
    })
    await expect(thumbnail(drawing)).rejects.toThrow('could not be made')
  })
})
