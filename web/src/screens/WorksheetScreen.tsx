// The one question: "Did I do what the sheet asks?" The printed worksheet, drawn on and marked (draw/Sheet.tsx).
import { DataView, EmptyState, PageHeader, Skeleton, useLoad } from 'strata-react'
import { api, keys } from '../api'
import { Sheet } from '../draw/Sheet'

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
