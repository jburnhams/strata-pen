// Drawing in jsdom, which lays nothing out and has no canvas: the sheet is given a place on screen and
// pointer events are sent to it, as a pen would.
import { act, screen } from '@testing-library/react'
import { vi } from 'vite-plus/test'

/** A canvas context that accepts every call and paints nothing: the pixels are the visual suite's to check. */
const blankContext = () => {
  const object: unknown = { addColorStop: () => {} }
  return new Proxy<Record<string | symbol, unknown>>(
    {},
    { get: (held, name) => (name in held ? held[name] : () => object) },
  ) as unknown as CanvasRenderingContext2D
}

export function layOut(width = 1000, height = 700) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(blankContext as never)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width, height }))
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height)
}

export const sheet = (name: RegExp) => screen.getByRole('img', { name })

export function draw(target: Element, from: [number, number], to: [number, number]) {
  const send = (type: string, [clientX, clientY]: [number, number], buttons: number) =>
    act(() => {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'pen',
          pressure: 0.5,
          button: type === 'pointermove' ? -1 : 0,
          buttons,
          clientX,
          clientY,
        }),
      )
    })
  send('pointerdown', from, 1)
  send('pointermove', to, 1)
  send('pointerup', to, 0)
}
