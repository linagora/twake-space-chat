import { type ReactElement, type ReactNode } from 'react'

import { Box, type ListItemButtonProps, Typography } from '@linagora/twake-mui'

import { groupByInitial, type Contact } from '@/domain/contact'
import { ListRows } from '@/ds/ListRow/ListRow'
import { Stack } from '@/ds/Stack/Stack'

import { ContactRow } from './ContactRow'
import { useIsDirectorySearching } from './useContactChoices'
import { useI18n } from './useI18n'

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
  start?: (contact: Contact) => ReactNode
  end?: (contact: Contact) => ReactNode
  isDetailed?: boolean
  isSpaced?: boolean
  ownUserId?: string
  noMatchHint?: string
  recent?: readonly Contact[]
}): ReactElement {
  const { t } = useI18n()
  const text = query.trim()
  const isSearching = useIsDirectorySearching(text)
  const isNoMatch = text.length >= 2 && !isSearching && contacts.length === 0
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
