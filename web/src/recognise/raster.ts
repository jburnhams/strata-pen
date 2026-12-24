// Strokes to the small picture the recognisers read. It is `render` in tools/train_recognisers.py: change both
// together, or the model sees something it was not trained on (a test holds it to `models/render.sample.json`, which that script writes).

/** A stroke's points in order, x right and y down, in any unit. Extra values (pressure, time) are ignored. */
export type Ink = readonly (readonly (readonly (number | undefined)[])[])[]

export const SIZE = 32
const MARGIN = 2
const HALF_WIDTH = 0.9

export type Box = { left: number; top: number; right: number; bottom: number }

/** The smallest box around the ink. The ink must have a point. */
export function bounds(ink: Ink): Box {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const stroke of ink)
    for (const [x = 0, y = 0] of stroke) {
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x)
      box.top = Math.min(box.top, y)
      box.bottom = Math.max(box.bottom, y)
    }
  return box
}

/** The ink scaled to fit a `size`×`size` byte picture, centred and anti-aliased; margin and line grow with `size`. */
export function render(ink: Ink, size = SIZE): Uint8Array {
  const image = new Uint8Array(size * size)
  const { left, top, right, bottom } = bounds(ink)
  const scale = (size - (2 * MARGIN * size) / SIZE) / Math.max(right - left, bottom - top, 1e-6)
  const dx = size / 2 - ((left + right) / 2) * scale
  const dy = size / 2 - ((top + bottom) / 2) * scale
  const reach = (HALF_WIDTH * size) / SIZE + 0.5
  for (const stroke of ink) {
    for (let i = 0; i < Math.max(1, stroke.length - 1); i++) {
      const from = stroke[i]!
      const to = stroke[i + 1] ?? from
      const ax = from[0]! * scale + dx
      const ay = from[1]! * scale + dy
      const vx = to[0]! * scale + dx - ax
      const vy = to[1]! * scale + dy - ay
      const norm = Math.max(vx * vx + vy * vy, 1e-9)
      const x1 = Math.min(size - 1, Math.ceil(Math.max(ax, ax + vx) + reach))
      const y1 = Math.min(size - 1, Math.ceil(Math.max(ay, ay + vy) + reach))
      for (let y = Math.max(0, Math.floor(Math.min(ay, ay + vy) - reach)); y <= y1; y++)
        for (let x = Math.max(0, Math.floor(Math.min(ax, ax + vx) - reach)); x <= x1; x++) {
          const px = x + 0.5 - ax
          const py = y + 0.5 - ay
          const t = Math.max(0, Math.min(1, (px * vx + py * vy) / norm))
          const value = Math.round(Math.max(0, Math.min(1, reach - Math.hypot(px - t * vx, py - t * vy))) * 255)
          if (value > image[y * size + x]!) image[y * size + x] = value
        }
    }
  }
  return image
}
