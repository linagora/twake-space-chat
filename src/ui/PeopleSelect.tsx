import { useRef, type ReactElement, type ReactNode } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Button, Chip, Typography } from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { parseMatrixUserId } from '@/domain/roomManagement'
import { CheckCircle } from '@/ds/CheckCircle/CheckCircle'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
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
 * The one picker of people (Flutter « Add people », D187): a search field,
 * the people picked as chips under it with their count and « Deselect all »,
 * then the people it is given A to Z, a checkbox before each row. The data source is the caller's: the
 * contacts for a new group or a direct chat, the members of a space or a
 * room for « Add members » and « Assign roles ». The caller filters
 * `people` by `query`, which it owns, so that a source may search a server.
 *
 * With `isSingle`, picking a person replaces the one picked. With
 * `allowTypedId`, a Matrix id typed in full is offered as a person. Picking
 * a row clears the search.
 */
export function PeopleSelect({
  people,
  recent,
  query,
  onQueryChange,
  picked,
  onChange,
  isSingle = false,
  allowTypedId = false,
  idPrefix,
  placeholder,
  locked,
  leading
}: {
  people: readonly Contact[]
  /** « People you talk to », shown before any search. */
  recent?: readonly Contact[]
  query: string
  onQueryChange: (query: string) => void
  picked: PickedPeople
  onChange: (picked: PickedPeople) => void
  isSingle?: boolean
  allowTypedId?: boolean
  /** Prefix of the test ids: `-search`, `-option`, `-picked`. */
  idPrefix: string
  placeholder?: string
  /** People shown greyed and not pickable: user id to the label at the end of the row. */
  locked?: ReadonlyMap<string, string>
  /** Before the search field: the back arrow of a page. */
  leading?: ReactNode
}): ReactElement {
  const { t } = useI18n()
  const searchRef = useRef<HTMLInputElement>(null)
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
    // Ready for the next name, from a row as from the cross of a chip
    searchRef.current?.focus()
  }

  return (
    <>
      {/* Sticky: the search (after the back arrow, if any), the people picked
          as chips and their count stay in view while the list scrolls */}
      <Stack sticky>
        <Stack direction="row" align="center" gap={1} paddingX={2} paddingY={1}>
          {leading}
          <Stack grow>
            <SearchField
              size="small"
              placeholder={placeholder ?? t('rooms.search')}
              value={query}
              onChange={event => {
                onQueryChange(event.target.value)
              }}
              onClear={() => {
                onQueryChange('')
              }}
              componentsProps={{
                inputBase: {
                  inputProps: {
                    'data-testid': `${idPrefix}-search`,
                    ref: searchRef
                  }
                }
              }}
            />
          </Stack>
        </Stack>
        {picked.size > 0 ? (
          <Stack direction="row" gap={1} paddingX={2} paddingY={0.5} wrap>
            {[...picked].map(([userId, person]) => (
              <Chip
                key={userId}
                variant="outlined"
                label={person.name}
                avatar={
                  <PersonAvatar
                    name={person.name}
                    mxcUrl={person.avatarUrl}
                    size={24}
                  />
                }
                data-testid={`${idPrefix}-picked`}
                deleteIcon={
                  <span
                    role="button"
                    aria-label={t('create.removePicked', { name: person.name })}
                  >
                    <Icon icon={Cross} size={16} />
                  </span>
                }
                onDelete={() => {
                  toggle(userId, person)
                }}
              />
            ))}
          </Stack>
        ) : null}
        {isSingle ? null : (
          <Stack
            direction="row"
            align="center"
            justify="space-between"
            paddingX={2}
            paddingY={0.5}
          >
            <Typography
              variant="body2"
              color="text.secondary"
              data-testid={`${idPrefix}-count`}
            >
              {t('create.selectedCount', { count: picked.size })}
            </Typography>
            <Button
              size="small"
              data-testid={`${idPrefix}-deselect-all`}
              disabled={picked.size === 0}
              onClick={() => {
                onChange(new Map())
              }}
            >
              {t('create.deselectAll')}
            </Button>
          </Stack>
        )}
      </Stack>
      {/* What a search finds, said when it changes (WCAG 4.1.3) */}
      <LiveStatus
        text={
          query.trim() === ''
            ? ''
            : t('create.peopleFound', { smart_count: shown.length })
        }
      />
      <ContactSections
        contacts={shown}
        recent={recent}
        query={query}
        rowProps={contact => ({
          'data-testid': `${idPrefix}-option`,
          role: 'checkbox',
          'aria-checked': picked.has(contact.userId),
          disabled: locked?.has(contact.userId),
          selected: picked.has(contact.userId),
          onClick: () => {
            toggle(contact.userId, {
              name: contact.displayName,
              avatarUrl: contact.avatarUrl
            })
            // The search is spent: the field is ready for the next person
            if (query !== '') onQueryChange('')
          }
        })}
        isDetailed
        start={contact => (
          <CheckCircle isSquare isChecked={picked.has(contact.userId)} />
        )}
        end={contact =>
          locked?.has(contact.userId) ? (
            <Typography variant="caption" color="text.secondary">
              {locked.get(contact.userId)}
            </Typography>
          ) : null
        }
      />
    </>
  )
}
