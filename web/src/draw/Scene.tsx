// The print of a worksheet that is not an object of the scene (words, stalks, berries), drawn from the server's
// description (src/app/worksheets.py) in sheet units, under `PenCanvas`'s own objects. The colours are those of
// print on white paper, not of the app's theme.
import type { Art } from '../api'

const INK = '#1b1b1f'
const line = { fill: 'none', stroke: INK, strokeWidth: 3 } as const

function Berry({ x, y }: { x: number; y: number }) {
  return (
    <g {...line}>
      <circle cx={x} cy={y + 3} r={15} />
      <path d={`M${x} ${y - 12}q2 -9 11 -11`} />
    </g>
  )
}

function Item({ art }: { art: Art }) {
  const { x, y, r } = art
  switch (art.kind) {
    case 'label':
      return (
        <text x={x} y={y} fontSize={26} fill={INK}>
          {art.text}
        </text>
      )
    case 'stalk':
      return <path d={`M${x} ${y - r}q4 -18 16 -20M${x + 6} ${y - r - 12}q18 -4 24 8q-18 6 -24 -8`} {...line} />
    case 'string':
      return <path d={`M${x} ${y + r}l-7 11h14ZM${x} ${y + r + 11}q14 22 -2 46`} {...line} />
    case 'berries': {
      // A row of two, or two rows, centred on the group.
      const spots = Array.from({ length: art.count }, (_, i) => {
        const rows = art.count > 2 ? 2 : 1
        const across = Math.ceil(art.count / rows)
        const row = Math.floor(i / across)
        const inRow = row === rows - 1 ? art.count - across * row : across
        return { x: x + ((i % across) - (inRow - 1) / 2) * 42, y: y + (row - (rows - 1) / 2) * 42 }
      })
      return (
        <>
          {spots.map((s, i) => (
            <Berry key={i} {...s} />
          ))}
        </>
      )
    }
    case 'digit':
      return (
        <text x={x} y={y + 14} fontSize={40} textAnchor="middle" fill={INK}>
          {art.text}
        </text>
      )
  }
}

export function Scene({ art }: { art: readonly Art[] }) {
  return (
    <g className="font-sans">
      {art.map((item, i) => (
        <Item key={i} art={item} />
      ))}
    </g>
  )
}
