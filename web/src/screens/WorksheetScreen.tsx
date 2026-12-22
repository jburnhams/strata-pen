// The one question: "Did I do what the sheet asks?" A printed scene to draw on with a pencil or a crayon;
// Check sends every line, with its timing, to the server, which reads and marks it (src/app/worksheets.py).
// The rubber takes whole lines away, so the print stays and only what is left counts. Play back shows
// the answer being made again.
import { Eraser, Highlighter, Pencil } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  AsyncButton,
  Button,
  ButtonLink,
  BRUSHES,
  DataView,
  type DrawingOp,
  drawingToSvg,
  EmptyState,
  emptyDrawing,
  PageHeader,
  SketchPad,
  Skeleton,
  Status,
  SwatchPicker,
  TilePicker,
  useAsyncAction,
  useCommands,
  useDrawing,
  useLoad,
} from 'strata-react'
import { api, keys, type PartResult, toServer, type Worksheet } from '../api'
import { COLOURS } from '../draw/paint'
import { drawingAt, playbackLength } from '../draw/playback'
import { Scene } from '../draw/Scene'

const TOOLS = [
  { value: 'pencil', label: 'Pencil', picture: <Pencil /> },
  { value: 'colour', label: 'Colour in', picture: <Highlighter /> },
  { value: 'rubber', label: 'Rubber', picture: <Eraser /> },
]

const PENCILS = COLOURS.filter(c => ['Black', 'Red', 'Green', 'Blue'].includes(c.label))

/** The server's word for what is not right yet, as a sentence for a child. */
export const hints: Record<string, string> = {
  off_by_one: 'Nearly: count them once more.',
  too_few: 'There is more to do.',
  too_many: 'That is more than it asks.',
  wrong_colour: 'Look at which colour it asks for.',
  wrong_objects: 'Look at which one it asks for.',
  missing_join: 'Some are not joined yet.',
  wrong_join: 'One line goes to the wrong place.',
  empty: 'Nothing drawn yet.',
}

export function WorksheetScreen() {
  const load = useLoad({ queryKey: keys.worksheets, queryFn: () => api.get('/api/worksheets') })
  return (
    <>
      <PageHeader title="Worksheet" scope="Draw on the page, then check it" />
      <DataView
        state={load}
        isEmpty={sheets => sheets.length === 0}
        skeleton={<Skeleton className="h-96 w-full" />}
        empty={<EmptyState title="No worksheets">The server has none yet.</EmptyState>}
      >
        {sheets => <Sheet sheet={sheets[0]} />}
      </DataView>
    </>
  )
}

function Sheet({ sheet }: { sheet: Worksheet }) {
  const state = useDrawing({ initial: () => emptyDrawing(sheet.width, sheet.height) })
  const [tool, setTool] = useState('pencil')
  const [colour, setColour] = useState('#1b1b1f')
  const [results, setResults] = useState<{ strokes: unknown; marks: PartResult[] } | null>(null)
  const [playing, setPlaying] = useState(false)
  useCommands(state.history.commands)
  const { drawing, log, history } = state
  // A mark is for the drawing it was made from: once a line changes, it no longer says anything.
  const marks = results?.strokes === drawing.strokes ? results.marks : null

  const check = useAsyncAction(async () => {
    const answer = await api.post('/api/worksheets/{worksheet_id}/answers', {
      path: { worksheet_id: sheet.id },
      json: { drawing: toServer(drawing), events: log as unknown as Record<string, unknown>[] },
    })
    setResults({ strokes: drawing.strokes, marks: answer.results })
  })

  const brush =
    tool === 'colour' ? { ...BRUSHES.marker, colour, width: 28, opacity: 0.8 } : { ...BRUSHES.pen, colour, width: 6, pressure: false }
  const right = marks?.filter(m => m.correct).length

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <TilePicker label="Tool" words tiles={TOOLS} value={tool} onChange={setTool} />
        <SwatchPicker label="Colour" colours={PENCILS} value={colour} onChange={setColour} />
      </div>
      {/* As tall as the sheet's own shape needs, so a phone gets no empty bands, and never taller than the screen. */}
      <div className="rounded-surface bg-muted" style={{ aspectRatio: `${sheet.width} / ${sheet.height}`, maxHeight: '75dvh' }}>
        {playing ? (
          <Playback sheet={sheet} log={log} onEnd={() => setPlaying(false)} />
        ) : (
          <SketchPad
            state={state}
            label={sheet.title}
            brush={brush}
            underlay={<Scene sheet={sheet} />}
            fixedSize
            keepAllPoints
            rubber="strokes"
            erasing={tool === 'rubber'}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AsyncButton
          variant="default"
          phase={check.phase}
          error={check.error}
          onPress={() => void check.run()}
          labels={{ idle: 'Check', pending: 'Checking…', done: 'Checked' }}
        />
        <Button variant="outline" disabled={!history.canUndo} onPress={history.undo}>
          Undo
        </Button>
        <Button variant="ghost" disabled={!log.length} onPress={() => setPlaying(p => !p)}>
          {playing ? 'Stop' : 'Play back'}
        </Button>
        <Button variant="ghost" disabled={!drawing.strokes.length} onPress={() => state.clear('start again')}>
          Start again
        </Button>
        <ButtonLink to="/" variant="ghost">
          Back to drawing
        </ButtonLink>
        {check.phase === 'error' && <p className="type-body-sm text-danger">{check.error} Your drawing is still here.</p>}
      </div>
      <section aria-labelledby="asks" className="grid gap-2">
        <h2 id="asks" className="type-heading">
          {marks ? `${right} of ${marks.length} right` : 'What to do'}
        </h2>
        <ul className="grid gap-2">
          {sheet.questions.map(q => {
            const mark = marks?.find(m => m.part === q.id)
            return (
              <li key={q.id} className="flex flex-wrap items-center gap-3">
                <span className="type-body">{q.ask}</span>
                {mark && <Status tone={mark.correct ? 'success' : 'warning'}>{mark.correct ? 'Right' : 'Not yet'}</Status>}
                {mark && !mark.correct && <span className="type-body-sm text-muted-foreground">{hints[mark.reason ?? ''] ?? ''}</span>}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function Playback({ sheet, log, onEnd }: { sheet: Worksheet; log: readonly DrawingOp[]; onEnd: () => void }) {
  const [ms, setMs] = useState(0)
  const length = useMemo(() => playbackLength(log), [log])
  useEffect(() => {
    let frame = 0
    const began = performance.now()
    const tick = () => {
      const now = performance.now() - began
      setMs(now)
      if (now < length) frame = requestAnimationFrame(tick)
      else onEnd()
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // The playback runs once for the log it was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, length])
  const svg = drawingToSvg(drawingAt(emptyDrawing(sheet.width, sheet.height), log, ms))
  return (
    <div className="flex size-full items-center justify-center">
      <div
        role="img"
        aria-label="Playing back your answer"
        className="relative max-h-full w-full bg-white"
        style={{ aspectRatio: `${sheet.width} / ${sheet.height}` }}
      >
        <Scene sheet={sheet} />
        <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} alt="" className="absolute inset-0 size-full" />
      </div>
    </div>
  )
}
