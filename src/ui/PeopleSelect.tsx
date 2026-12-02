import {
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject
} from 'react'

import { Button, Chip, Typography } from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { isOnOtherServer, parseMatrixUserId } from '@/domain/roomManagement'
import { CheckCircle } from '@/ds/CheckCircle/CheckCircle'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { ContactSections } from './ContactSections'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The people picked: user id to name and picture. */
export type PickedPeople = ReadonlyMap<
  string,
  { name: string; avatarUrl: string | null }
>

/**
 * The one picker of people (Flutter « Add people », D187): a search field,
 * then the people it is given A to Z, a checkbox before each row. The people
 * picked show in the `PickedFooter` the caller puts outside its scroller. The data source is the caller's: the
 * contacts for a new group or a direct chat, the members of a space or a
 * room for « Add members » and « Assign roles ». The caller filters
 * `people` by `query`, which it owns, so that a source may search a server.
 *
 * With `isSingle`, picking a person replaces the one picked. With
 * `allowTypedId`, a Matrix id typed in full is offered as a person. Picking
 * a row clears the search. With several people, a person of the own server
 * shows `@localpart`; another server's shows the whole id and « External ».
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
  leading,
  searchRef: givenSearchRef,
  canSelectAll = false,
  noMatchHint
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
  /** Prefix of the test ids: `-search`, `-option`. */
  idPrefix: string
  placeholder?: string
  /** People shown greyed and not pickable: user id to the label at the end of the row. */
  locked?: ReadonlyMap<string, string>
  /** Before the search field: the back arrow of a page. */
  leading?: ReactNode
  /** The search field, to give it the focus from the footer of the caller. */
  searchRef?: RefObject<HTMLInputElement | null>
  /** « Select all » over the list (Assign roles only). */
  canSelectAll?: boolean
  /** Under « No contact matches »: how to find who the search does not. */
  noMatchHint?: string
}): ReactElement {
  const { t } = useI18n()
  const { userId: ownUserId } = useChatApp()
  const ownSearchRef = useRef<HTMLInputElement>(null)
  const searchRef = givenSearchRef ?? ownSearchRef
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
  // « Select all » takes the people shown, never a locked one
  const pickable = shown.filter(person => !locked?.has(person.userId))
  const toggle = (
    userId: string,
    person: { name: string; avatarUrl: string | null }
  ): void => {
    const next = new Map(isSingle ? [] : picked)
    if (picked.has(userId)) next.delete(userId)
    else next.set(userId, person)
    onChange(next)
    // Ready for the next name
    searchRef.current?.focus()
  }

  return (
    <>
      {/* Sticky: the search (after the back arrow, if any) stays in view while
          the list scrolls */}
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
        {canSelectAll ? (
          <Stack direction="row" justify="end" paddingX={2} paddingY={0.5}>
            <Button
              size="small"
              data-testid={`${idPrefix}-select-all`}
              disabled={pickable.length === 0}
              onClick={() => {
                onChange(
                  new Map(
                    pickable.map(person => [
                      person.userId,
                      {
                        name: person.displayName,
                        avatarUrl: person.avatarUrl
                      }
                    ])
                  )
                )
              }}
            >
              {t('create.selectAll')}
            </Button>
          </Stack>
        ) : null}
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
        noMatchHint={noMatchHint}
        ownUserId={isSingle ? undefined : ownUserId}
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
        isSpaced={!isSingle}
        start={contact => (
          <CheckCircle isSquare isChecked={picked.has(contact.userId)} />
        )}
        end={contact =>
          locked?.has(contact.userId) ? (
            <Typography variant="caption" color="text.secondary">
              {locked.get(contact.userId)}
            </Typography>
          ) : !isSingle && isOnOtherServer(contact.userId, ownUserId) ? (
            <Chip
              size="small"
              variant="outlined"
              label={t('members.external')}
            />
          ) : null
        }
      />
    </>
  )
}
