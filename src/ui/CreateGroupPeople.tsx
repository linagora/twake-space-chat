import { useState, type ReactElement } from 'react'

import { PillButton } from '@/ds/PillButton/PillButton'
import { Stack } from '@/ds/Stack/Stack'

import { PeopleSelect, type PickedPeople } from './PeopleSelect'
import { useContactChoices } from './useContactChoices'
import { useI18n } from './useI18n'

export type { PickedPeople }

/**
 * The first step of a new group (D187, Figma « Add people »): the shared
 * `PeopleSelect` over the contacts, « Next » across the bottom. Nobody
 * picked is allowed: the group starts with its creator and people join
 * later.
 */
export function CreateGroupPeople({
  picked,
  onChange,
  onNext
}: {
  picked: PickedPeople
  onChange: (picked: PickedPeople) => void
  onNext: () => void
}): ReactElement {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const choices = useContactChoices(query)

  return (
    <Stack grow data-testid="create-group-people">
      <Stack grow scroll>
        <PeopleSelect
          people={choices}
          query={query}
          onQueryChange={setQuery}
          picked={picked}
          onChange={onChange}
          idPrefix="create-people"
        />
      </Stack>
      <PillButton data-testid="create-group-next" onClick={onNext}>
        {t('create.next')}
      </PillButton>
    </Stack>
  )
}
