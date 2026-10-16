import { useState, type ReactElement } from 'react'

import { Chip } from '@linagora/twake-mui'

import { CheckCircle } from '@/ds/CheckCircle/CheckCircle'
import { PillButton } from '@/ds/PillButton/PillButton'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { ContactSections } from './ContactSections'
import { PersonAvatar } from './PersonAvatar'
import { useContactChoices } from './useContactChoices'
import { useI18n } from './useI18n'

/** The people picked for a new group: user id to name and picture. */
export type PickedPeople = ReadonlyMap<
  string,
  { name: string; avatarUrl: string | null }
>

/**
 * The first step of a new group (D187, Figma « Add people »): a search
 * holding the people picked as chips, the contacts A to Z, a tick at the
 * end of a picked row, « Next » across the bottom. Nobody picked is
 * allowed: the group starts with its creator and people join later.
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
  const toggle = (
    userId: string,
    person: { name: string; avatarUrl: string | null }
  ): void => {
    const next = new Map(picked)
    if (!next.delete(userId)) next.set(userId, person)
    onChange(next)
  }

  return (
    <Stack grow data-testid="create-group-people">
      <Stack paddingX={2} paddingY={1}>
        <SearchField
          size="small"
          placeholder={picked.size > 0 ? undefined : t('rooms.search')}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
          }}
          onClear={() => {
            setQuery('')
          }}
          componentsProps={{
            inputBase: {
              inputProps: { 'data-testid': 'create-people-search' },
              // The people picked sit in the field, before what is typed
              sx: { flexWrap: 'wrap', gap: 0.5 },
              startAdornment:
                picked.size > 0
                  ? [...picked].map(([userId, person]) => (
                      <Chip
                        key={userId}
                        size="small"
                        label={person.name}
                        avatar={
                          <PersonAvatar
                            name={person.name}
                            mxcUrl={person.avatarUrl}
                            size={20}
                          />
                        }
                        data-testid="create-picked"
                        onDelete={() => {
                          toggle(userId, person)
                        }}
                      />
                    ))
                  : undefined
            }
          }}
        />
      </Stack>
      <Stack grow scroll>
        <ContactSections
          contacts={choices}
          query={query}
          rowProps={contact => ({
            'data-testid': 'create-people-option',
            role: 'checkbox',
            'aria-checked': picked.has(contact.userId),
            selected: picked.has(contact.userId),
            onClick: () => {
              toggle(contact.userId, {
                name: contact.displayName,
                avatarUrl: contact.avatarUrl
              })
            }
          })}
          end={contact => (
            <CheckCircle isSquare isChecked={picked.has(contact.userId)} />
          )}
        />
      </Stack>
      <PillButton data-testid="create-group-next" onClick={onNext}>
        {t('create.next')}
      </PillButton>
    </Stack>
  )
}
