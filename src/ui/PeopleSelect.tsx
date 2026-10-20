import { type ReactElement } from 'react'

import { Chip } from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { parseMatrixUserId } from '@/domain/roomManagement'
import { CheckCircle } from '@/ds/CheckCircle/CheckCircle'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { ContactSections } from './ContactSections'
import { PersonAvatar } from './PersonAvatar'
import { useI18n } from './useI18n'

/** The people picked: user id to name and picture. */
export type PickedPeople = ReadonlyMap<
  string,
  { name: string; avatarUrl: string | null }
>

/**
 * The one picker of people (Figma « Add people », D187): a search field
 * holding the people picked as chips, then the people it is given A to Z,
 * a tick at the end of a picked row. The data source is the caller's: the
 * contacts for a new group or a direct chat, the members of a space or a
 * room for « Add members » and « Assign roles ». The caller filters
 * `people` by `query`, which it owns, so that a source may search a server.
 *
 * With `isSingle`, picking a person replaces the one picked. With
 * `allowTypedId`, a Matrix id typed in full is offered as a person.
 */
export function PeopleSelect({
  people,
  query,
  onQueryChange,
  picked,
  onChange,
  isSingle = false,
  allowTypedId = false,
  idPrefix,
  placeholder
}: {
  people: readonly Contact[]
  query: string
  onQueryChange: (query: string) => void
  picked: PickedPeople
  onChange: (picked: PickedPeople) => void
  isSingle?: boolean
  allowTypedId?: boolean
  /** Prefix of the test ids: `-search`, `-option`, `-picked`. */
  idPrefix: string
  placeholder?: string
}): ReactElement {
  const { t } = useI18n()
  const typed = allowTypedId ? parseMatrixUserId(query.trim()) : null
  const shown =
    typed && !people.some(person => person.userId === typed)
      ? [
          {
            userId: typed,
            displayName: typed,
            firstName: null,
            lastName: null,
            emails: [],
            phones: [],
            avatarUrl: null
          },
          ...people
        ]
      : people
  const toggle = (
    userId: string,
    person: { name: string; avatarUrl: string | null }
  ): void => {
    const next = new Map(isSingle ? [] : picked)
    if (picked.has(userId)) next.delete(userId)
    else next.set(userId, person)
    onChange(next)
  }

  return (
    <>
      <Stack paddingX={2} paddingY={1}>
        <SearchField
          size="small"
          placeholder={
            picked.size > 0 ? undefined : (placeholder ?? t('rooms.search'))
          }
          value={query}
          onChange={event => {
            onQueryChange(event.target.value)
          }}
          onClear={() => {
            onQueryChange('')
          }}
          componentsProps={{
            inputBase: {
              inputProps: { 'data-testid': `${idPrefix}-search` },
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
                        data-testid={`${idPrefix}-picked`}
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
      <ContactSections
        contacts={shown}
        query={query}
        rowProps={contact => ({
          'data-testid': `${idPrefix}-option`,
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
    </>
  )
}
