// The paint box: what each tool draws with, the colours, sizes and stamps. Widths are in the sheet's
// units, which are CSS pixels of the screen the picture was begun on.
import { BRUSHES, type Brush, eraserBrush, withBase } from 'strata-react'

export type Tool = 'pen' | 'marker' | 'crayon' | 'rainbow' | 'stamp' | 'rubber'
export type Size = 's' | 'm' | 'l'

export const COLOURS = [
  { value: '#1b1b1f', label: 'Black' },
  { value: '#dc2626', label: 'Red' },
  { value: '#f97316', label: 'Orange' },
  { value: '#facc15', label: 'Yellow' },
  { value: '#16a34a', label: 'Green' },
  { value: '#2563eb', label: 'Blue' },
  { value: '#7c3aed', label: 'Purple' },
  { value: '#ec4899', label: 'Pink' },
  { value: '#92400e', label: 'Brown' },
]

const WIDTHS: Record<Tool, Record<Size, number>> = {
  pen: { s: 4, m: 9, l: 18 },
  marker: { s: 14, m: 26, l: 46 },
  crayon: { s: 14, m: 28, l: 52 },
  rainbow: { s: 10, m: 20, l: 38 },
  stamp: { s: 48, m: 88, l: 150 },
  rubber: { s: 24, m: 48, l: 96 },
}

export const SIZES = [
  { value: 's', label: 'Small', dot: 8 },
  { value: 'm', label: 'Medium', dot: 16 },
  { value: 'l', label: 'Big', dot: 28 },
]

export const STAMPS = [
  ['star', 'Star'],
  ['red-heart', 'Heart'],
  ['sun', 'Sun'],
  ['cherry-blossom', 'Flower'],
  ['butterfly', 'Butterfly'],
  ['cat-face', 'Cat'],
  ['dog-face', 'Dog'],
  ['frog', 'Frog'],
  ['unicorn', 'Unicorn'],
  ['rocket', 'Rocket'],
].map(([value, label]) => ({ value, label }))

/** Where a stamp's picture is served (web/public, the Noto colour emoji). */
export const stampSrc = (name: string) => withBase(`/stamp-${name}.svg`)

export const widthOf = (tool: Tool, size: Size) => WIDTHS[tool][size]

export function brushFor(tool: Tool, colour: string, size: Size): Brush {
  const width = widthOf(tool, size)
  switch (tool) {
    case 'pen':
      return { ...BRUSHES.pen, colour, width }
    case 'marker':
      return { ...BRUSHES.marker, colour, width, opacity: 0.85 }
    case 'crayon':
      return { ...BRUSHES.pencil, colour, width, opacity: 1, hardness: 1 }
    case 'rainbow':
      return { ...BRUSHES.marker, colour, width, opacity: 1, rainbow: true }
    case 'stamp':
      return { ...BRUSHES.marker, colour, width, opacity: 1 }
    case 'rubber':
      return eraserBrush(width)
  }
}
