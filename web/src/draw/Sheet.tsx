// One printed sheet and its marking, for the worksheet and the tracing and colouring exercises: strata-react's
// `PenCanvas` draws; Done sends its event log and the raw recording of every sample to the server, which replays
// and marks it (src/app/worksheets.py). Play back shows the answer being made again.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  ButtonLink,
  type CanvasResponse,
  createInkRecorder,
  format,
  PenCanvas,
  type PenCanvasStimulus,
  Status,
  useAsyncAction,
} from 'strata-react'
import { useKeep } from '../keep'
import { api, type Marked, type Worksheet } from '../api'
import { canvasAt, playbackLength } from './playback'
import { Scene } from './Scene'

const lastSeq = (response: CanvasResponse | undefined) => response?.events.at(-1)?.seq

export function Sheet({ sheet }: { sheet: Worksheet }) {
  const [response, setResponse] = useState<CanvasResponse>()
  const [marked, setMarked] = useState<Marked | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const latest = useRef(response)
  const [recorder] = useState(() => createInkRecorder())
  const change = (next: CanvasResponse | undefined) => {
    latest.current = next
    setResponse(next)
    // A mark is for the drawing it was made from: once that changes, it no longer says anything.
    setMarked(null)
  }

  const check = useAsyncAction(async (sent: CanvasResponse) => {
    const answer = await api.post('/api/worksheets/{worksheet_id}/answers', {
      path: { worksheet_id: sheet.id },
      json: {
        response: sent as unknown as Record<string, unknown>,
        recording: recorder.take() as unknown as Record<string, unknown>,
      },
    })
    if (lastSeq(sent) === lastSeq(latest.current)) setMarked(answer)
  })

  // Kept as it goes, so a sheet left without Done is not lost. Named afresh for each go at it.
  const [visit] = useState(() => `sheet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`)
  useKeep(
    response?.events.length ? `${visit}-${attempt}` : undefined,
    response?.events.length ? { kind: 'sheet', context: sheet.id, response: response as unknown as Record<string, unknown> } : null,
  )

  const replay = useReplay(playing ? response : undefined, () => setPlaying(false))
  const right = marked?.results.filter(m => m.correct).length
  const allRight = marked !== null && right === marked.results.length

  return (
    <div className="grid gap-3">
      {/* Never wider than lets the whole sheet (10:7) fit on a short screen. */}
      <div className="mx-auto w-full" style={{ maxWidth: 'calc(70dvh * 10 / 7)' }}>
        <PenCanvas
          key={attempt}
          // The whole sheet in view at every width, not strata-react's sideways paging for 64px cards.
          minWidth={0}
          stimulus={sheet.stimulus as unknown as PenCanvasStimulus}
          background={<Scene art={sheet.art} />}
          recorder={recorder}
          label={playing ? 'Playing back your answer' : sheet.title}
          value={replay ?? response}
          disabled={playing}
          onChange={change}
          onSubmit={sent => void check.run(sent)}
          verdict={marked && { correct: allRight, score: right! / marked.results.length }}
          feedback={marked && { message: marked.message, highlight: marked.highlight }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" disabled={!response?.events.length} onPress={() => setPlaying(p => !p)}>
          {playing ? 'Stop' : 'Play back'}
        </Button>
        {/* A sheet that is all right is finished and locked, so this is the way on. */}
        {allRight && (
          <Button
            variant="outline"
            onPress={() => {
              change(undefined)
              recorder.reset()
              setAttempt(a => a + 1)
            }}
          >
            Start again
          </Button>
        )}
        <ButtonLink to="/" variant="ghost">
          Back to drawing
        </ButtonLink>
        {check.phase === 'pending' && <p className="type-body-sm text-muted-foreground">Checking…</p>}
        {check.phase === 'error' && <p className="type-body-sm text-danger">{check.error} Your drawing is still here.</p>}
      </div>
      <section aria-labelledby="asks" className="grid gap-2">
        <h2 id="asks" className="type-heading">
          {marked ? `${right} of ${marked.results.length} right` : 'What to do'}
        </h2>
        <ul className="grid gap-2">
          {sheet.questions.map(q => {
            const mark = marked?.results.find(m => m.part === q.id)
            return (
              <li key={q.id} className="flex flex-wrap items-center gap-3">
                <span className="type-body">{q.ask}</span>
                {mark && <Status tone={mark.correct ? 'success' : 'warning'}>{mark.correct ? 'Right' : 'Not yet'}</Status>}
                {mark?.measures?.map(m => (
                  <span key={m.label} className="type-body-sm text-muted-foreground">
                    {m.label}: {format.share(m.share)}
                  </span>
                ))}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

/** The response as far as the playback has got, or `undefined` when nothing is playing. */
function useReplay(response: CanvasResponse | undefined, onEnd: () => void) {
  const [ms, setMs] = useState(0)
  const length = useMemo(() => playbackLength(response?.events ?? []), [response])
  useEffect(() => {
    if (!response) return
    setMs(0)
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
    // The playback runs once for the answer it was started with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response, length])
  return useMemo(() => response && canvasAt(response, ms), [response, ms])
}
