// The one question: "What did I write?" A child prints a word or a number on writing lines and sees what the
// app read, character by character. It shows what was written, spelling mistakes and all: there is no
// dictionary, so nothing is corrected, and a character it cannot tell is a question mark, not a best guess.
import { Eraser, Palette, Undo2 } from 'lucide-react'
import { useMemo } from 'react'
import {
  Button,
  ButtonLink,
  DataView,
  type Drawing,
  EmptyState,
  IconButton,
  SketchPad,
  Skeleton,
  ToggleGroup,
  useCommands,
  useDrawing,
  useSearchParam,
} from 'strata-react'
import { brushFor } from '../draw/paint'
import { kept, useKeep } from '../keep'
import { type Character, LINES, read, written } from '../recognise/letters'
import type { Model } from '../recognise/model'
import { type Ink } from '../recognise/raster'
import { useModel } from '../recognise/useModel'

const BRUSH = brushFor('marker', '#1b1b1f', 's')
const SHEET = { width: 800, height: 400, strokes: [] }
const KINDS = [
  { value: 'letters', label: 'Letters' },
  { value: 'numbers', label: 'Numbers' },
]

export function WriteScreen() {
  const [chosen] = useSearchParam('kind', { default: 'letters' as string })
  const kind = chosen === 'numbers' ? 'numbers' : 'letters'
  const model = useModel('letters')
  const state = useDrawing({ initial: SHEET })
  useCommands(state.history.commands)
  const ink: Ink = useMemo(() => state.drawing.strokes.map(s => s.points), [state.drawing.strokes])

  return (
    <main className="flex h-dvh touch-manipulation flex-col gap-2 p-2 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="type-title">Write</h1>
        <ToggleGroup label="What I am writing" options={KINDS} param="kind" />
        <div className="flex flex-wrap items-center gap-1">
          <IconButton icon={Undo2} variant="ghost" label="Undo" disabled={!state.history.canUndo} onPress={state.history.undo} />
          <Button variant="default" disabled={!ink.length} onPress={() => state.clear('start again')}>
            <Eraser aria-hidden className="size-4" />
            Start again
          </Button>
          <ButtonLink to="/" variant="ghost">
            <Palette aria-hidden className="size-4" />
            Draw
          </ButtonLink>
        </div>
      </div>
      <DataView
        state={model}
        isEmpty={() => false}
        skeleton={<Skeleton className="h-24 w-full" />}
        empty={<EmptyState title="No reader">The reading model is missing.</EmptyState>}
      >
        {loaded => <Reading model={loaded} drawing={state.drawing} ink={ink} kind={kind} />}
      </DataView>
      <div className="min-h-0 flex-1 rounded-surface bg-muted">
        <SketchPad state={state} label="My writing" brush={BRUSH} fixedSize keepAllPoints underlay={<WritingLines />} />
      </div>
    </main>
  )
}

function WritingLines() {
  const { base, unit } = LINES
  return (
    <svg viewBox={`0 0 ${SHEET.width} ${SHEET.height}`} className="size-full text-muted-foreground" aria-hidden>
      {[base - 2 * unit, base + unit].map(y => (
        <line key={y} x1={0} x2={SHEET.width} y1={y} y2={y} stroke="currentColor" opacity={0.25} />
      ))}
      <line x1={0} x2={SHEET.width} y1={base - unit} y2={base - unit} stroke="currentColor" opacity={0.5} strokeDasharray="12 10" />
      <line x1={0} x2={SHEET.width} y1={base} y2={base} stroke="currentColor" strokeWidth={2} />
    </svg>
  )
}

function Reading({ model, drawing, ink, kind }: { model: Model; drawing: Drawing; ink: Ink; kind: 'letters' | 'numbers' }) {
  const found: Character[] = useMemo(() => read(model, ink, { kind, lines: LINES }), [model, ink, kind])
  const first = drawing.strokes[0]
  useKeep(
    first && `write-${first.id}`,
    first ? { kind: 'write', context: kind, drawing: kept(drawing), outcome: [written(found)].filter(Boolean) } : null,
  )
  if (!found.length)
    return (
      <p role="status" className="min-h-24 type-body text-muted-foreground">
        Print on the lines, with a small gap between {kind}.
      </p>
    )
  return (
    <div className="grid min-h-24 justify-items-center gap-1">
      <p role="status" className="type-figure">
        <span className="sr-only">I read: </span>
        {written(found)}
      </p>
      <ul aria-label="Other readings of each character" className="flex flex-wrap justify-center gap-3">
        {found.map((c, i) => (
          <li key={i} className="type-body-sm text-muted-foreground tabular-nums">
            {c.guesses.map(g => `${g.label} ${Math.round(g.chance * 100)}%`).join(' · ')}
          </li>
        ))}
      </ul>
    </div>
  )
}
