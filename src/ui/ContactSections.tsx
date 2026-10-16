import { type ReactElement, type ReactNode } from 'react'

import {
  Box,
  List,
  ListItem,
  ListItemAvatar,
  type ListItemButtonProps,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { groupByInitial, type Contact } from '@/domain/contact'
import { Highlight } from '@/ds/Highlight/Highlight'
import { PickRowButton } from '@/ds/PickRowButton/PickRowButton'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useI18n } from './useI18n'
import { usePresenceText } from './useStatus'

function LastSeen({ userId }: { userId: string }): ReactElement | null {
  const text = usePresenceText(userId)
  return text ? (
    <Typography variant="caption" color="text.secondary" noWrap>
      {text}
    </Typography>
  ) : null
}

/**
 * The contacts of the Create flow A to Z (D187): a letter over each group,
 * each person a row with avatar, name and last activity. What a row does is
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
          <List dense>
            {people.map(contact => (
              <ListItem key={contact.userId} disablePadding>
                <PickRowButton {...rowProps(contact)}>
                  <ListItemAvatar>
                    <PersonAvatar
                      name={contact.displayName}
                      mxcUrl={contact.avatarUrl}
                      size={40}
                    />
                  </ListItemAvatar>
                  <ListItemText
                    primary={
                      <Highlight text={contact.displayName} query={query} />
                    }
                    secondary={<LastSeen userId={contact.userId} />}
                  />
                  {end?.(contact)}
                </PickRowButton>
              </ListItem>
            ))}
          </List>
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
