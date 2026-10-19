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
  end
}: {
  contacts: readonly Contact[]
  query: string
  rowProps: (contact: Contact) => ListItemButtonProps & {
    'data-testid'?: string
  }
  /** At the end of a row: the tick of a picked person. */
  end?: (contact: Contact) => ReactNode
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
                end={end?.(contact)}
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
