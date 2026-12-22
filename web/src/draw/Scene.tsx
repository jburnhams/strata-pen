// A worksheet's printed scene, drawn from the server's description (src/app/worksheets.py) in sheet
// units, under the ink. The colours are those of print on white paper, not of the app's theme.
import type { Art, Worksheet } from '../api'

const INK = '#2b2b30'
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
    case 'box':
      return <rect x={x} y={y} width={art.width} height={art.height} rx={12} {...line} strokeDasharray="10 8" />
    case 'apple':
      return (
        <g {...line}>
          <circle cx={x} cy={y} r={r} />
          <path d={`M${x} ${y - r}q4 -18 16 -20M${x + 6} ${y - r - 12}q18 -4 24 8q-18 6 -24 -8`} />
        </g>
      )
    case 'balloon':
      return (
        <g {...line}>
          <circle cx={x} cy={y} r={r} />
          <path d={`M${x} ${y + r}l-7 11h14ZM${x} ${y + r + 11}q14 22 -2 46`} />
        </g>
      )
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
    case 'number':
      return (
        <g>
          <circle cx={x} cy={y} r={r} {...line} />
          <text x={x} y={y + 14} fontSize={40} textAnchor="middle" fill={INK}>
            {art.text}
          </text>
        </g>
      )
  }
}

export function Scene({ sheet }: { sheet: Worksheet }) {
  return (
    <svg viewBox={`0 0 ${sheet.width} ${sheet.height}`} preserveAspectRatio="none" aria-hidden className="size-full font-sans">
      {sheet.art.map((art, i) => (
        <Item key={i} art={art} />
      ))}
    </svg>
  )
}
