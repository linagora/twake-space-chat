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

export type PickedPeople = ReadonlyMap<
  string,
  { name: string; avatarUrl: string | null }
>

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
  recent?: readonly Contact[]
  query: string
  onQueryChange: (query: string) => void
  picked: PickedPeople
  onChange: (picked: PickedPeople) => void
  isSingle?: boolean
  allowTypedId?: boolean
  idPrefix: string
  placeholder?: string
  locked?: ReadonlyMap<string, string>
  leading?: ReactNode
  searchRef?: RefObject<HTMLInputElement | null>
  canSelectAll?: boolean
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
  const pickable = shown.filter(person => !locked?.has(person.userId))
  const toggle = (
    userId: string,
    person: { name: string; avatarUrl: string | null }
  ): void => {
    const next = new Map(isSingle ? [] : picked)
    if (picked.has(userId)) next.delete(userId)
    else next.set(userId, person)
    onChange(next)
    searchRef.current?.focus()
  }

  return (
    <>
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
