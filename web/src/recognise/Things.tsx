// The one question: "What can it guess?" Everything the guesser knows, so nobody is left drawing something it has
// never heard of. A search box, because three hundred things are too many to read through for one.
import { List } from 'lucide-react'
import { useState } from 'react'
import { Button, Dialog, Field, Input } from 'strata-react'
import { sayable } from './combine'

export function Things({ labels }: { labels: readonly string[] }) {
  const [find, setFind] = useState('')
  const things = labels.filter(sayable).sort((a, b) => a.localeCompare(b, 'en'))
  const wanted = find.trim().toLowerCase()
  const shown = things.filter(t => t.toLowerCase().includes(wanted))
  return (
    <Dialog
      title="Things I can guess"
      description={`${things.length} things. I can't guess anything that is not on this list.`}
      size="lg"
      onOpenChange={() => setFind('')}
      trigger={
        <Button variant="ghost">
          <List aria-hidden className="size-4" />
          What can you guess?
        </Button>
      }
    >
      <div className="grid gap-3">
        <Field label="Find a thing">
          <Input type="search" value={find} onChange={e => setFind(e.target.value)} />
        </Field>
        {shown.length ? (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 type-body sm:grid-cols-3">
            {shown.map(t => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        ) : (
          <p className="type-body text-muted-foreground">I don't know that one.</p>
        )}
      </div>
    </Dialog>
  )
}
