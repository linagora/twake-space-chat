import { type ReactElement, type ReactNode } from 'react'

import {
  ListItem,
  ListItemText,
  type ListItemButtonProps
} from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { Highlight } from '@/ds/Highlight/Highlight'
import { ListRowButton } from '@/ds/ListRow/ListRow'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { Stack } from '@/ds/Stack/Stack'
import { rem } from '@/ds/rem'

import { PersonAvatar } from './PersonAvatar'
import { usePresence, usePresenceText } from './useStatus'

/**
 * A person as a row: avatar, name, last seen (D179) or the e-mail when the
 * server hides the presence. The one row of the Contacts tab and of the
 * Create flow (D231); `start` is the checkbox of a person picked.
 */
export function ContactRow({
  contact,
  query,
  start,
  end,
  isDetailed = false,
  ...button
}: {
  contact: Contact
  query: string
  /** Before the avatar: the checkbox of a person picked. */
  start?: ReactNode
  end?: ReactNode
  /** Large avatar, then the Matrix id and the e-mail on their own lines. */
  isDetailed?: boolean
} & ListItemButtonProps & { 'data-testid'?: string }): ReactElement {
  const presence = usePresenceText(contact.userId)
  const isOnline = usePresence(contact.userId)?.isOnline === true
  const secondary = contact.emails[0] ?? contact.userId
  return (
    <ListItem disablePadding>
      <ListRowButton {...button}>
        {start}
        <PersonAvatar
          name={contact.displayName}
          mxcUrl={contact.avatarUrl}
          size={isDetailed ? 56 : roomAvatarSize(0, false)}
        />
        <ListItemText
          // The name as in the room list; under it, in the secondary colour
          primary={
            <Highlight
              text={contact.displayName}
              query={query}
              isAccent={isDetailed}
            />
          }
          slotProps={{
            primary: {
              noWrap: true,
              sx: {
                fontSize: rem(14),
                fontWeight: 500,
                letterSpacing: '0.25px'
              }
            },
            secondary: {
              noWrap: true,
              variant: 'caption',
              // « Online » in blue, as the « Contact list » of Library Twake
              sx: {
                fontWeight: 500,
                ...(isOnline && { color: 'primary.main' })
              },
              // A long address cut by its ellipsis shows whole on hover
              title: presence || isDetailed ? undefined : secondary
            }
          }}
          secondary={
            isDetailed ? (
              <>
                <Stack component="span">
                  <Highlight text={contact.userId} query={query} isAccent />
                </Stack>
                {contact.emails[0] ? (
                  <Stack component="span">
                    <Highlight
                      text={contact.emails[0]}
                      query={query}
                      isAccent
                    />
                  </Stack>
                ) : null}
              </>
            ) : (
              (presence ?? <Highlight text={secondary} query={query} />)
            )
          }
        />
        {end}
      </ListRowButton>
    </ListItem>
  )
}
