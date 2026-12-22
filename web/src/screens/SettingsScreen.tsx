// The one question: "How is the app set up, and how do I change it?" Two tabs whose choice lives in the URL:
// whether worksheet answers are kept and the server helps guess, and light or dark.
import { useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import {
  AsyncButton,
  ChoiceGroup,
  ColorSchemeChoice,
  DataView,
  EmptyState,
  PageHeader,
  Skeleton,
  Tabs,
  useAsyncAction,
  useLoad,
} from 'strata-react'
import { api, keys, type Settings } from '../api'

const tabs = [
  { value: 'general', label: 'General' },
  { value: 'appearance', label: 'Appearance' },
]

export function SettingsScreen() {
  return (
    <>
      <PageHeader title="Settings" scope="Saved on this computer, for every browser that opens the app" />
      <Tabs param="tab" items={tabs} label="Settings">
        {tab => (tab === 'appearance' ? <Appearance /> : <General />)}
      </Tabs>
    </>
  )
}

function General() {
  const load = useLoad({ queryKey: keys.settings, queryFn: () => api.get('/api/settings') })
  return (
    <DataView
      state={load}
      isEmpty={() => false}
      skeleton={<FormSkeleton />}
      empty={<EmptyState title="No settings">The server sent none.</EmptyState>}
    >
      {s => <SettingsForm current={s} />}
    </DataView>
  )
}

function FormSkeleton() {
  return (
    <div className="grid max-w-xl gap-6" aria-hidden>
      <Skeleton className="h-4 w-40" />
      {[0, 1].map(i => (
        <Skeleton key={i} className="h-10 w-2/3" />
      ))}
      <Skeleton className="h-(--control-h) w-32" />
    </div>
  )
}

export function SettingsForm({ current }: { current: Settings }) {
  const queryClient = useQueryClient()
  const [record, setRecord] = useState(current.record)
  const [second, setSecond] = useState(current.second_opinion)

  const save = useAsyncAction(async () => {
    await api.put('/api/settings', { json: { record, second_opinion: second } })
    await queryClient.invalidateQueries({ queryKey: keys.settings })
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void save.run()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-xl gap-6">
      <ChoiceGroup
        legend="What is drawn"
        name="record"
        value={record}
        onChange={v => setRecord(v as Settings['record'])}
        choices={[
          {
            value: 'on',
            label: 'Keep them',
            detail: 'Pictures, games, writing and worksheets stay on this computer, to play back or mark again.',
          },
          { value: 'off', label: 'Do not keep them', detail: 'Only pictures kept with Keep are saved.' },
        ]}
      />
      <ChoiceGroup
        legend="Guessing game"
        name="second_opinion"
        value={second}
        onChange={v => setSecond(v as Settings['second_opinion'])}
        choices={[
          { value: 'on', label: 'Second opinion', detail: 'This computer also guesses, with a 22 MB model it fetches once.' },
          { value: 'off', label: 'Browser only', detail: 'Drawings stay in the browser.' },
        ]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <AsyncButton
          type="submit"
          variant="default"
          phase={save.phase}
          error={save.error}
          labels={{ idle: 'Save settings', pending: 'Saving…', done: 'Saved' }}
        />
        {save.phase === 'error' && <p className="type-body-sm text-danger">{save.error} The settings were not changed.</p>}
      </div>
    </form>
  )
}

function Appearance() {
  return (
    <div className="grid max-w-xl gap-3">
      <ColorSchemeChoice legend="Colour scheme" />
      <p className="type-body-sm text-muted-foreground">Kept in this browser only.</p>
    </div>
  )
}
