import { useState, type ReactElement } from 'react'

import { Stack } from '@/ds/Stack/Stack'

import { PeopleSelect } from '../PeopleSelect'
import { useContactChoices } from '../useContactChoices'
import { useI18n } from '../useI18n'

export interface PickedPerson {
  userId: string
  name: string
}

/**
 * The one person of a direct chat, among the contacts (shared picker).
 * Used by: CreateRoomView, for the `direct` kind.
 */
export function DirectPerson({
  person,
  onPick
}: {
  person: PickedPerson | null
  onPick: (person: PickedPerson | null) => void
}): ReactElement {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const choices = useContactChoices(query)
  return (
    <Stack data-testid="create-person">
      <PeopleSelect
        isSingle
        allowTypedId
        people={choices}
        query={query}
        onQueryChange={setQuery}
        picked={
          new Map(
            person
              ? [[person.userId, { name: person.name, avatarUrl: null }]]
              : []
          )
        }
        onChange={next => {
          const [first] = [...next]
          onPick(first ? { userId: first[0], name: first[1].name } : null)
        }}
        idPrefix="create-person"
        placeholder={t('create.person')}
      />
    </Stack>
  )
}
