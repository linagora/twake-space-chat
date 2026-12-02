import { useIsFetching } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'

import { Box, type ListItemButtonProps, Typography } from '@linagora/twake-mui'

import { groupByInitial, type Contact } from '@/domain/contact'
import { ListRows } from '@/ds/ListRow/ListRow'
import { Stack } from '@/ds/Stack/Stack'

import { ContactRow } from './ContactRow'
import { useChatApp } from './chatAppContext'
import { contactSearchKey } from './useContactChoices'
import { useI18n } from './useI18n'

/**
 * The contacts of the Create flow A to Z (D187): a letter over each group,
 * each person the row of the Contacts tab. What a row does is
 * the caller's: open a direct room, or pick the person for a group.
 */
export function ContactSections({
  contacts,
  query,
  rowProps,
  start,
  end,
  isDetailed,
  isSpaced,
  ownUserId,
  noMatchHint,
  recent = []
}: {
  contacts: readonly Contact[]
  query: string
  rowProps: (contact: Contact) => ListItemButtonProps & {
    'data-testid'?: string
  }
  /** Before a row: the checkbox of a picked person. */
  start?: (contact: Contact) => ReactNode
  end?: (contact: Contact) => ReactNode
  /** Rows with the id and the e-mail under the name (the people picker). */
  isDetailed?: boolean
  /** Air around the line between two rows (the picker of several people). */
  isSpaced?: boolean
  /** The user: a person of the same server shows `@localpart` (the picker). */
  ownUserId?: string
  /** Under « No contact matches »: how to find who the search does not. */
  noMatchHint?: string
  /** « People you talk to » (UX-2), over the letters; only before a search. */
  recent?: readonly Contact[]
}): ReactElement {
  const { t } = useI18n()
  const { accountKey } = useChatApp()
  const text = query.trim()
  // « No match » only once the directory was asked: from 2 letters, as
  // `useContactChoices`, and after its answer
  const isSearching =
    useIsFetching({ queryKey: contactSearchKey(accountKey, text) }) > 0
  const isNoMatch = text.length >= 2 && !isSearching && contacts.length === 0
  // One person is one row: those of « People you talk to » leave the A to Z
  const isRecentShown = text === '' && recent.length > 0
  const recentIds = new Set(isRecentShown ? recent.map(c => c.userId) : [])
  const alphabetical = contacts.filter(c => !recentIds.has(c.userId))
  const section = (
    key: string,
    title: string,
    people: readonly Contact[]
  ): ReactElement => (
    <Box key={key}>
      <Stack paddingX={2} paddingY={0.5}>
        <Typography variant="subtitle2" component="h2" color="text.secondary">
          {title}
        </Typography>
      </Stack>
      {/* A checkbox before the avatar moves the name: the line goes across */}
      <ListRows hasAvatars={!start} isSpaced={isSpaced}>
        {people.map(contact => (
          <ContactRow
            key={contact.userId}
            contact={contact}
            query={query}
            start={start?.(contact)}
            end={end?.(contact)}
            isDetailed={isDetailed}
            ownUserId={ownUserId}
            {...rowProps(contact)}
          />
        ))}
      </ListRows>
    </Box>
  )
  return (
    <>
      {isRecentShown ? section('recent', t('contacts.talkedTo'), recent) : null}
      {groupByInitial(alphabetical).map(({ letter, people }) =>
        section(letter, letter, people)
      )}
      {isNoMatch ? (
        <Stack padding={2}>
          <Typography variant="body2" color="text.secondary">
            {t('contacts.noMatch')}
          </Typography>
          {noMatchHint ? (
            <Typography variant="body2" color="text.secondary">
              {noMatchHint}
            </Typography>
          ) : null}
        </Stack>
      ) : null}
    </>
  )
}
