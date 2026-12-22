// The one question: "What shall I draw?" The sheet fills the screen, with no app frame, and everything a
// child needs is a big target around it: tools above, colours and sizes below. The line is drawn by
// strata-react's SketchPad, outside React, so it keeps up with a pen.
//
// Nothing a child does here needs a confirm dialog: Undo takes back a line or a cleared sheet, the
// picture is written to this browser after every line, and opening another picture first keeps this one.
import { useQueryClient } from '@tanstack/react-query'
import {
  Eraser,
  FilePlus,
  Images,
  ListChecks,
  Paintbrush,
  PenLine,
  PenTool,
  Pencil,
  Rainbow,
  Redo2,
  Settings,
  Sparkles,
  Stamp,
  Type,
  Undo2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import {
  AsyncButton,
  Button,
  ButtonLink,
  DataView,
  EmptyState,
  IconButton,
  SizePicker,
  SketchPad,
  Skeleton,
  SwatchPicker,
  TilePicker,
  useAsyncAction,
  useCommands,
  useDrawing,
  useLoad,
} from 'strata-react'
import { api, fromServer, keys, type PictureOut, toServer } from '../api'
import { kept as asKept, useKeep } from '../keep'
import { type Board, readBoard, writeBoard } from '../draw/board'
import { saveImage, thumbnail } from '../draw/files'
import { brushFor, COLOURS, SIZES, type Size, stampSrc, STAMPS, type Tool, widthOf } from '../draw/paint'

const TOOLS = [
  { value: 'pen', label: 'Pen', picture: <PenLine /> },
  { value: 'marker', label: 'Marker', picture: <Paintbrush /> },
  { value: 'crayon', label: 'Crayon', picture: <Pencil /> },
  { value: 'rainbow', label: 'Rainbow', picture: <Rainbow /> },
  { value: 'stamp', label: 'Stamps', picture: <Stamp /> },
  { value: 'rubber', label: 'Rubber', picture: <Eraser /> },
]

export function DrawScreen() {
  const [params] = useSearchParams()
  const id = Number(params.get('picture'))
  return Number.isInteger(id) && id > 0 ? <OpenPicture id={id} /> : <DrawingBoard />
}

/** Keeps the sheet's strokes in the gallery, as a new picture or over the one they came from. */
async function keep(board: Board): Promise<number> {
  const body = { drawing: toServer(board.drawing), thumbnail: await thumbnail(board.drawing) }
  if (board.id !== null) {
    try {
      return (await api.put('/api/pictures/{picture_id}', { path: { picture_id: board.id }, json: body })).id
    } catch (e) {
      // Removed from the gallery since it was opened: keep it again as a new one.
      if (!(e instanceof Error && 'status' in e && e.status === 404)) throw e
    }
  }
  return (await api.post('/api/pictures', { json: body })).id
}

/** A picture chosen in the gallery: put it on the sheet, keeping what was there first, then show the sheet. */
function OpenPicture({ id }: { id: number }) {
  const load = useLoad({
    queryKey: [...keys.pictures, id],
    queryFn: () => api.get('/api/pictures/{picture_id}', { path: { picture_id: id } }),
  })
  return (
    <main className="grid h-dvh content-center gap-4 p-4">
      <DataView
        state={load}
        isEmpty={() => false}
        skeleton={<Skeleton className="h-96 w-full" />}
        empty={<EmptyState title="No picture">There is nothing to open.</EmptyState>}
      >
        {picture => <PutOnSheet picture={picture} />}
      </DataView>
      <ButtonLink to="/pictures" variant="outline">
        My pictures
      </ButtonLink>
    </main>
  )
}

function PutOnSheet({ picture }: { picture: PictureOut }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<'working' | 'done' | 'failed'>('working')
  // Once only, also under StrictMode's second run: a second would keep the held sheet twice.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      const held = readBoard()
      if (!held.kept && held.drawing.strokes.length) {
        await keep(held)
        await queryClient.invalidateQueries({ queryKey: keys.pictures })
      }
      writeBoard({ drawing: fromServer(picture.drawing), id: picture.id, kept: true })
      setState('done')
    })().catch(() => setState('failed'))
  }, [picture, queryClient])
  if (state === 'done') return <Navigate to="/" replace />
  return <p role="status">{state === 'failed' ? 'The picture on the sheet could not be kept, so it was not replaced.' : 'Opening…'}</p>
}

function DrawingBoard() {
  const [start] = useState(readBoard)
  const state = useDrawing({ initial: start.drawing })
  // Which gallery picture the sheet is, told by its first stroke: a new picture has none or another, Undo brings
  // it back with the old one, and a Keep that answers after New picture cannot claim the fresh sheet.
  const [owner, setOwner] = useState(start.id === null ? null : { id: start.id, first: start.drawing.strokes[0]?.id })
  const [keptStrokes, setKeptStrokes] = useState(start.kept ? state.drawing.strokes : null)
  const [held, setHeld] = useState(true)
  const [tool, setTool] = useState<Tool>('crayon')
  const [colour, setColour] = useState('#2563eb')
  const [size, setSize] = useState<Size>('m')
  const [stamp, setStamp] = useState('star')
  const queryClient = useQueryClient()
  const { drawing, history } = state
  const blank = drawing.strokes.length === 0
  const id = owner && drawing.strokes[0]?.id === owner.first ? owner.id : null
  const kept = keptStrokes === drawing.strokes

  useCommands(history.commands)
  // A sheet is named by its first line: the same after a reload, new after New picture, back again with Undo.
  useKeep(drawing.strokes[0] && `draw-${drawing.strokes[0].id}`, blank ? null : { kind: 'draw', drawing: asKept(drawing) })
  useEffect(() => setHeld(writeBoard({ drawing, id, kept })), [drawing, id, kept])

  const save = useAsyncAction(async () => {
    const strokes = drawing.strokes
    const saved = await keep({ drawing, id, kept })
    setOwner({ id: saved, first: strokes[0]?.id })
    setKeptStrokes(strokes)
    await queryClient.invalidateQueries({ queryKey: keys.pictures })
    await queryClient.invalidateQueries({ queryKey: keys.system })
  })
  const share = useAsyncAction(() => saveImage(drawing))

  // What is drawn next is a new picture; the kept one stays as it is.
  const startAgain = () => state.clear('start again')

  return (
    <main className="flex h-dvh touch-manipulation flex-col gap-2 p-2 select-none">
      <h1 className="sr-only">Draw</h1>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TilePicker label="Tool" words tiles={TOOLS} value={tool} onChange={t => setTool(t as Tool)} />
        <div className="flex flex-wrap items-center gap-1">
          <IconButton icon={Undo2} variant="ghost" label="Undo" disabled={!history.canUndo} onPress={history.undo} />
          <IconButton icon={Redo2} variant="ghost" label="Redo" disabled={!history.canRedo} onPress={history.redo} />
          <Button variant="ghost" disabled={blank} onPress={startAgain}>
            <FilePlus aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">New picture</span>
          </Button>
          <AsyncButton
            variant="outline"
            disabled={blank}
            phase={share.phase}
            error={share.error}
            onPress={() => void share.run()}
            labels={{ idle: 'Save image', pending: 'Saving…', done: 'Saved' }}
          />
          <AsyncButton
            variant="default"
            disabled={blank}
            phase={save.phase}
            error={save.error}
            onPress={() => void save.run()}
            labels={{ idle: 'Keep', pending: 'Keeping…', done: 'Kept' }}
          />
          <ButtonLink to="/pictures" variant="ghost">
            <Images aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">My pictures</span>
          </ButtonLink>
          <ButtonLink to="/worksheet" variant="ghost">
            <ListChecks aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">Worksheet</span>
          </ButtonLink>
          <ButtonLink to="/exercises" variant="ghost">
            <PenTool aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">Trace and colour</span>
          </ButtonLink>
          <ButtonLink to="/guess" variant="ghost">
            <Sparkles aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">Guess</span>
          </ButtonLink>
          <ButtonLink to="/write" variant="ghost">
            <Type aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">Write</span>
          </ButtonLink>
          <ButtonLink to="/settings" variant="ghost">
            <Settings aria-hidden className="size-4" />
            <span className="sr-only md:not-sr-only">Settings</span>
          </ButtonLink>
        </div>
      </div>
      {(save.phase === 'error' || share.phase === 'error') && (
        <p role="alert" className="type-body-sm text-danger">
          {save.error ?? share.error} The picture is still here.
        </p>
      )}
      {!held && (
        <p role="alert" className="type-body-sm text-danger">
          This browser cannot hold the picture any more. Press Keep so it is not lost.
        </p>
      )}
      <div className="min-h-0 flex-1 rounded-surface bg-muted">
        <SketchPad
          state={state}
          label="My picture"
          brush={brushFor(tool, colour, size)}
          eraserWidth={widthOf('rubber', size)}
          stamp={tool === 'stamp' ? { src: stampSrc(stamp), size: widthOf('stamp', size) } : null}
        />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
        {tool === 'stamp' ? (
          <TilePicker
            label="Stamp"
            tiles={STAMPS.map(s => ({ ...s, picture: <img src={stampSrc(s.value)} alt="" className="size-8" /> }))}
            value={stamp}
            onChange={setStamp}
          />
        ) : (
          tool !== 'rubber' && tool !== 'rainbow' && <SwatchPicker label="Colour" colours={COLOURS} value={colour} onChange={setColour} />
        )}
        <SizePicker label="Size" sizes={SIZES} value={size} onChange={s => setSize(s as Size)} />
      </div>
    </main>
  )
}
