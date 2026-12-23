// The one question: "What am I drawing?" The child draws and the app guesses after every line, changing its
// mind as the picture grows. It is a game, not a mark: nothing is kept, and it may be wrong out loud. The lines go
// only to this app's own server, for its second opinion.
import { Eraser, Images, Palette, Undo2 } from 'lucide-react'
import { useMemo } from 'react'
import { Button, ButtonLink, DataView, EmptyState, IconButton, SketchPad, Skeleton, useCommands, useDrawing } from 'strata-react'
import { brushFor } from '../draw/paint'
import type { Guesser } from '../recognise/guesser'
import type { Ink } from '../recognise/raster'
import { Things } from '../recognise/Things'
import { say } from '../recognise/say'
import { useGuesser, useGuesses } from '../recognise/useGuesses'

const BRUSH = brushFor('marker', '#1b1b1f', 's')

export function GuessScreen() {
  const guesser = useGuesser()
  const state = useDrawing({ initial: { width: 0, height: 0, strokes: [] } })
  useCommands(state.history.commands)
  const ink: Ink = useMemo(() => state.drawing.strokes.map(s => s.points), [state.drawing.strokes])
  const blank = ink.length === 0

  return (
    <main className="flex h-dvh touch-manipulation flex-col gap-2 p-2 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="type-title">Guess my drawing</h1>
        <div className="flex flex-wrap items-center gap-1">
          <IconButton icon={Undo2} variant="ghost" label="Undo" disabled={!state.history.canUndo} onPress={state.history.undo} />
          <Button variant="default" disabled={blank} onPress={() => state.clear('start again')}>
            <Eraser aria-hidden className="size-4" />
            New drawing
          </Button>
          <ButtonLink to="/" variant="ghost">
            <Palette aria-hidden className="size-4" />
            Draw
          </ButtonLink>
          <ButtonLink to="/pictures" variant="ghost">
            <Images aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">My pictures</span>
          </ButtonLink>
        </div>
      </div>
      <DataView
        state={guesser}
        isEmpty={() => false}
        skeleton={<Skeleton className="h-10 w-full" />}
        empty={<EmptyState title="No guesser">The guessing model is missing.</EmptyState>}
      >
        {loaded => (
          <div className="grid justify-items-center">
            <Guesses guesser={loaded} ink={ink} />
            <Things labels={loaded.labels} />
          </div>
        )}
      </DataView>
      <div className="min-h-0 flex-1 rounded-surface bg-muted">
        <SketchPad state={state} label="My drawing" brush={BRUSH} />
      </div>
    </main>
  )
}

function Guesses({ guesser, ink }: { guesser: Guesser; ink: Ink }) {
  const guesses = useGuesses(guesser, ink)
  const said = guesses && say(guesses.slice(0, 3))
  return (
    <div role="status" className="grid min-h-16 content-center justify-items-center text-center">
      {said ? (
        <>
          <p className="type-title">{said.main}</p>
          {said.others && <p className="type-body-sm text-muted-foreground">{said.others}</p>}
        </>
      ) : (
        <p className="type-body text-muted-foreground">Draw something: a house, a fish, a bike…</p>
      )}
    </div>
  )
}
