// The one question: "Can I follow the line, and colour inside it?" Tracing and colouring-in sheets, one at a
// time, chosen by name; the chosen one is in the URL, so it can be linked and reloaded.
import { Paintbrush, PenLine } from 'lucide-react'
import { DataView, EmptyState, PageHeader, Skeleton, TilePicker, useLoad, useSearchParam } from 'strata-react'
import { api, keys, type Worksheet } from '../api'
import { Sheet } from '../draw/Sheet'

export function ExercisesScreen() {
  const load = useLoad({ queryKey: keys.exercises, queryFn: () => api.get('/api/exercises') })
  return (
    <>
      <PageHeader title="Trace and colour" scope="Follow the grey line, or colour inside the shape" />
      <DataView
        state={load}
        isEmpty={sheets => sheets.length === 0}
        skeleton={<Skeleton className="h-96 w-full" />}
        empty={<EmptyState title="No exercises">The server has none yet.</EmptyState>}
      >
        {sheets => <Choose sheets={sheets} />}
      </DataView>
    </>
  )
}

function Choose({ sheets }: { sheets: Worksheet[] }) {
  const [id, setId] = useSearchParam('exercise', { default: sheets[0].id })
  const sheet = sheets.find(s => s.id === id) ?? sheets[0]
  const tiles = sheets.map(s => ({
    value: s.id,
    label: s.title,
    picture: (s.stimulus as { line_width?: number }).line_width ? <Paintbrush /> : <PenLine />,
  }))
  return (
    <div className="grid gap-3">
      <TilePicker label="Exercise" words tiles={tiles} value={sheet.id} onChange={setId} />
      <Sheet key={sheet.id} sheet={sheet} />
    </div>
  )
}
