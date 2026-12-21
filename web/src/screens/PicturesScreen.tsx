// The one question: "Which of my pictures do I want?" Big thumbnails, newest work first. Opening one puts
// it back on the sheet; removing one has an Undo and no dialog.
import { useQueryClient } from '@tanstack/react-query'
import { ButtonLink, Button, DataView, EmptyState, format, PageHeader, Skeleton, UndoBar, useLoad, useUndoable } from 'strata-react'
import { api, keys, type PictureSummary } from '../api'

export function PicturesScreen() {
  const load = useLoad({ queryKey: keys.pictures, queryFn: () => api.get('/api/pictures') })
  const queryClient = useQueryClient()
  const undoable = useUndoable()
  const shown = load.status === 'ready' ? load.data.filter(p => !undoable.isRemoved(String(p.id))) : []

  const remove = (p: PictureSummary) =>
    undoable.schedule({
      id: String(p.id),
      message: 'Removed a picture.',
      failure: 'The picture is back: removing it did not go through.',
      commit: async () => {
        await api.delete('/api/pictures/{picture_id}', { path: { picture_id: p.id } })
        await queryClient.invalidateQueries({ queryKey: keys.pictures })
        await queryClient.invalidateQueries({ queryKey: keys.system })
      },
    })

  return (
    <>
      <PageHeader title="My pictures" scope="Kept in the app’s database" />
      <DataView
        state={load}
        isEmpty={() => shown.length === 0}
        skeleton={
          <div aria-hidden className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {[0, 1, 2].map(i => (
              <Skeleton key={i} className="h-40 w-full" />
            ))}
          </div>
        }
        empty={
          <EmptyState title="No pictures yet" action={<ButtonLink to="/">Draw one</ButtonLink>}>
            Draw something and press Keep, and it will be here.
          </EmptyState>
        }
      >
        {() => (
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {shown.map(p => {
              const when = format.dateTime(p.updated)
              return (
                <li key={p.id} className="grid gap-2 rounded-surface border border-border p-2">
                  <img src={p.thumbnail} alt={`Picture from ${when}`} className="h-40 w-full rounded-control bg-white object-contain" />
                  <p className="type-caption text-muted-foreground">{when}</p>
                  <div className="flex flex-wrap gap-2">
                    <ButtonLink to={`/?picture=${p.id}`} variant="outline" aria-label={`Open picture from ${when}`}>
                      Open
                    </ButtonLink>
                    <Button variant="ghost" aria-label={`Remove picture from ${when}`} onPress={() => remove(p)}>
                      Remove
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </DataView>
      <UndoBar undoable={undoable} />
    </>
  )
}
