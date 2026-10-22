import { type ReactElement, type ReactNode } from 'react'

import { Box, type ListItemButtonProps, Typography } from '@linagora/twake-mui'

import { groupByInitial, type Contact } from '@/domain/contact'
import { ListRows } from '@/ds/ListRow/ListRow'
import { Stack } from '@/ds/Stack/Stack'

import { ContactRow } from './ContactRow'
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
  isDetailed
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
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      {groupByInitial(contacts).map(({ letter, people }) => (
        <Box key={letter}>
          <Stack paddingX={2} paddingY={0.5}>
            <Typography
              variant="subtitle2"
              component="h2"
              color="text.secondary"
            >
              {letter}
            </Typography>
          </Stack>
          <ListRows>
            {people.map(contact => (
              <ContactRow
                key={contact.userId}
                contact={contact}
                query={query}
                start={start?.(contact)}
                end={end?.(contact)}
                isDetailed={isDetailed}
                {...rowProps(contact)}
              />
            ))}
          </ListRows>
        </Box>
      ))}
      {query.trim() !== '' && contacts.length === 0 ? (
        <Stack padding={2}>
          <Typography variant="body2" color="text.secondary">
            {t('contacts.noMatch')}
          </Typography>
        </Stack>
      ) : null}
    </>
  )
}
