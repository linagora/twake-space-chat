import { useRef, useState, type ReactElement, type ReactNode } from 'react'

import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PillButton } from '@/ds/PillButton/PillButton'
import { Stack } from '@/ds/Stack/Stack'

import { PeopleSelect, type PickedPeople } from './PeopleSelect'
import { PickedFooter, withCount } from './PickedFooter'
import { useContactChoices, useRecentPeople } from './useContactChoices'
import { useI18n } from './useI18n'

export type { PickedPeople }

/**
 * The first step of a new group (D187, Figma « Add people »): the shared
 * `PeopleSelect` over the contacts, « Next » across the bottom. Nobody
 * picked is allowed: the group starts with its creator and people join
 * later.
 */
export function CreateGroupPeople({
  back,
  picked,
  onChange,
  onNext,
  onCancel
}: {
  /** The back arrow, drawn before the search: this step has no header. */
  back: ReactNode
  picked: PickedPeople
  onChange: (picked: PickedPeople) => void
  onNext: () => void
  onCancel: () => void
}): ReactElement {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const choices = useContactChoices(query)
  const recent = useRecentPeople()

  return (
    <Stack grow data-testid="create-group-people">
      <PaneHeader
        level={1}
        isTitleHidden
        focusKey="people"
        title={t('create.addPeople')}
      />
      <Stack grow scroll isBarHiddenOnPhone>
        <PeopleSelect
          leading={back}
          people={choices}
          recent={recent}
          query={query}
          onQueryChange={setQuery}
          picked={picked}
          onChange={onChange}
          idPrefix="create-people"
          searchRef={searchRef}
        />
      </Stack>
      <PickedFooter
        idPrefix="create-people"
        picked={picked}
        onChange={onChange}
        searchRef={searchRef}
      />
      <PillButton
        data-testid="create-group-next"
        onClick={onNext}
        cancel={{
          children: t('common.cancel'),
          'data-testid': 'create-cancel-button',
          onClick: onCancel
        }}
      >
        {withCount(t('create.next'), picked.size)}
      </PillButton>
    </Stack>
  )
}
